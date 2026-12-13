// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

/// @notice ERC-4337 packed user operation (EntryPoint 0.7 layout).
struct PackedUserOperation {
    address sender;
    uint256 nonce;
    bytes initCode;
    bytes callData;
    bytes32 accountGasLimits;
    uint256 preVerificationGas;
    bytes32 gasFees;
    bytes paymasterAndData;
    bytes signature;
}

/// @notice Read-only Kernel surface the validator needs during validation.
interface IKernelView {
    function rootValidator() external view returns (bytes21);
    function currentNonce() external view returns (uint32);
}

/// @title GuardianRecoveryValidator
/// @notice Kernel v3 (EIP-7579) regular validator implementing timelocked
///         guardian recovery of the root (sudo) validator.
///
/// Lifecycle per account:
///   1. The sudo owner installs this validator (guardians, threshold,
///      timelock delay, admin, rotation target validator).
///   2. A guardian proposes a new owner (EIP-712 signature). Other guardians
///      approve on-chain. Any guardian may pause a proposal exactly once;
///      the admin (or the proposer) may cancel it.
///   3. After `timelockDelay` with threshold approvals and no pause/cancel,
///      an approving guardian submits a UserOperation through this validator
///      whose only permitted execution is `changeRootValidator` to the
///      preconfigured rotation validator with the proposed new owner.
///
/// This contract is deployed once and shared by many accounts; all state is
/// keyed by the account (`msg.sender` during Kernel validation/install).
contract GuardianRecoveryValidator {
    // ---- types ------------------------------------------------------------
    struct Config {
        address admin;
        address rotationValidator;
        uint64 timelockDelay;
        uint256 threshold;
        address[] guardians;
    }

    struct Proposal {
        address newOwner;
        address proposer;
        uint64 proposedAt;
        uint32 approvals;
        bool paused;
        bool pauseUsed;
        bool cancelled;
        bool executed;
    }

    // ---- errors -------------------------------------------------------------
    error NotInstalled();
    error AlreadyInstalled();
    error InvalidConfig();
    error NotGuardian();
    error ProposalExists();
    error ProposalNotFound();
    error ProposalInactive();
    error AlreadyApproved();
    error AlreadyPaused();
    error NotAuthorized();
    error InvalidSignature();

    // ---- events -------------------------------------------------------------
    event RecoveryProposed(address indexed account, bytes32 indexed proposalId, address newOwner, address proposer);
    event RecoveryApproved(address indexed account, bytes32 indexed proposalId, address guardian, uint32 approvals);
    event RecoveryPaused(address indexed account, bytes32 indexed proposalId, address guardian);
    event RecoveryCancelled(address indexed account, bytes32 indexed proposalId, address canceller);
    event RecoveryExecuted(address indexed account, bytes32 indexed proposalId, address newOwner);
    event GuardiansUpdated(address indexed account, uint256 guardianCount, uint256 threshold);

    // ---- EIP-712 ------------------------------------------------------------
    bytes32 internal constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 internal constant PROPOSE_TYPEHASH = keccak256("Proposal(address account,address newOwner,bytes32 salt)");
    bytes32 internal constant APPROVE_TYPEHASH = keccak256("Approve(address account,bytes32 proposalId)");
    bytes32 internal constant PAUSE_TYPEHASH = keccak256("Pause(address account,bytes32 proposalId)");
    bytes32 internal constant CANCEL_TYPEHASH = keccak256("Cancel(address account,bytes32 proposalId)");

    bytes4 internal constant EXECUTE_USER_OP_SELECTOR =
        bytes4(keccak256("executeUserOp((address,uint256,bytes,bytes,bytes32,uint256,bytes32,bytes,bytes),bytes32)"));
    bytes4 internal constant EXECUTE_SELECTOR = bytes4(keccak256("execute(bytes32,bytes)"));
    bytes4 internal constant CHANGE_ROOT_SELECTOR =
        bytes4(keccak256("changeRootValidator(bytes21,address,bytes,bytes)"));

    // ---- storage --------------------------------------------------------------
    mapping(address => Config) internal _configs;
    mapping(address => mapping(address => bool)) public isGuardian;
    mapping(address => mapping(bytes32 => Proposal)) public proposals;
    mapping(address => mapping(bytes32 => mapping(address => bool))) public hasApproved;

    // ---- module lifecycle -----------------------------------------------------
    /// @dev enableData = abi.encode(admin, rotationValidator, timelockDelay, threshold, guardians)
    function onInstall(bytes calldata data) external payable {
        (address admin, address rotationValidator, uint64 timelockDelay, uint256 threshold, address[] memory guardians) =
            abi.decode(data, (address, address, uint64, uint256, address[]));
        if (_configs[msg.sender].admin != address(0)) revert AlreadyInstalled();
        if (admin == address(0) || rotationValidator == address(0)) revert InvalidConfig();
        if (threshold == 0 || threshold > guardians.length) revert InvalidConfig();
        Config storage config = _configs[msg.sender];
        config.admin = admin;
        config.rotationValidator = rotationValidator;
        config.timelockDelay = timelockDelay;
        config.threshold = threshold;
        for (uint256 i = 0; i < guardians.length; i++) {
            address guardian = guardians[i];
            if (guardian == address(0) || isGuardian[msg.sender][guardian]) revert InvalidConfig();
            isGuardian[msg.sender][guardian] = true;
            config.guardians.push(guardian);
        }
    }

    function onUninstall(bytes calldata) external payable {
        Config storage config = _configs[msg.sender];
        if (config.admin == address(0)) revert NotInstalled();
        for (uint256 i = 0; i < config.guardians.length; i++) {
            delete isGuardian[msg.sender][config.guardians[i]];
        }
        delete _configs[msg.sender];
    }

    function isModuleType(uint256 moduleType) external pure returns (bool) {
        return moduleType == 1; // MODULE_TYPE_VALIDATOR
    }

    function isInitialized(address account) external view returns (bool) {
        return _configs[account].admin != address(0);
    }

    function isEnabled(address account, bytes4) external view returns (bool) {
        return _configs[account].admin != address(0);
    }

    function getGuardians(address account) external view returns (address[] memory) {
        return _configs[account].guardians;
    }

    function getConfig(address account)
        external
        view
        returns (address admin, address rotationValidator, uint64 timelockDelay, uint256 threshold)
    {
        Config storage config = _configs[account];
        return (config.admin, config.rotationValidator, config.timelockDelay, config.threshold);
    }

    // ---- EIP-712 digests (public for clients/tests) -----------------------------
    function domainSeparator() public view returns (bytes32) {
        return keccak256(
            abi.encode(
                DOMAIN_TYPEHASH,
                keccak256(bytes("GuardianRecovery")),
                keccak256(bytes("1")),
                block.chainid,
                address(this)
            )
        );
    }

    function proposalDigest(address account, address newOwner, bytes32 salt) public view returns (bytes32) {
        return _typedHash(PROPOSE_TYPEHASH, abi.encode(account, newOwner, salt));
    }

    function approveDigest(address account, bytes32 proposalId) public view returns (bytes32) {
        return _typedHash(APPROVE_TYPEHASH, abi.encode(account, proposalId));
    }

    function pauseDigest(address account, bytes32 proposalId) public view returns (bytes32) {
        return _typedHash(PAUSE_TYPEHASH, abi.encode(account, proposalId));
    }

    function cancelDigest(address account, bytes32 proposalId) public view returns (bytes32) {
        return _typedHash(CANCEL_TYPEHASH, abi.encode(account, proposalId));
    }

    function _typedHash(bytes32 typeHash, bytes memory encoded) internal view returns (bytes32) {
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), keccak256(abi.encodePacked(typeHash, encoded))));
    }

    // ---- proposal lifecycle -------------------------------------------------------
    function propose(address account, address newOwner, bytes32 salt, bytes calldata signature)
        external
        returns (bytes32 proposalId)
    {
        if (_configs[account].admin == address(0)) revert NotInstalled();
        if (newOwner == address(0)) revert InvalidConfig();
        proposalId = keccak256(abi.encode(account, newOwner, salt));
        if (proposals[account][proposalId].proposedAt != 0) revert ProposalExists();
        address signer = _recover(proposalDigest(account, newOwner, salt), signature);
        if (!isGuardian[account][signer]) revert NotGuardian();
        proposals[account][proposalId] = Proposal({
            newOwner: newOwner,
            proposer: msg.sender,
            proposedAt: uint64(block.timestamp),
            approvals: 1,
            paused: false,
            pauseUsed: false,
            cancelled: false,
            executed: false
        });
        hasApproved[account][proposalId][signer] = true;
        emit RecoveryProposed(account, proposalId, newOwner, msg.sender);
    }

    function approve(address account, bytes32 proposalId, bytes calldata signature) external {
        Proposal storage proposal = _activeProposal(account, proposalId);
        if (proposal.paused) revert ProposalInactive();
        address signer = _recover(approveDigest(account, proposalId), signature);
        if (!isGuardian[account][signer]) revert NotGuardian();
        if (hasApproved[account][proposalId][signer]) revert AlreadyApproved();
        hasApproved[account][proposalId][signer] = true;
        proposal.approvals += 1;
        emit RecoveryApproved(account, proposalId, signer, proposal.approvals);
    }

    /// @notice A guardian may pause a proposal exactly once (veto window).
    function pause(address account, bytes32 proposalId, bytes calldata signature) external {
        Proposal storage proposal = _activeProposal(account, proposalId);
        if (proposal.pauseUsed) revert AlreadyPaused();
        address signer = _recover(pauseDigest(account, proposalId), signature);
        if (!isGuardian[account][signer]) revert NotGuardian();
        proposal.paused = true;
        proposal.pauseUsed = true;
        emit RecoveryPaused(account, proposalId, signer);
    }

    /// @notice The admin (by signature) or the proposer (by caller) may cancel.
    function cancel(address account, bytes32 proposalId, bytes calldata signature) external {
        Proposal storage proposal = _proposalsOrRevert(account, proposalId);
        if (proposal.executed) revert ProposalInactive();
        bool authorized = msg.sender == proposal.proposer;
        if (!authorized) {
            address signer = _recover(cancelDigest(account, proposalId), signature);
            authorized = signer == _configs[account].admin;
        }
        if (!authorized) revert NotAuthorized();
        proposal.cancelled = true;
        emit RecoveryCancelled(account, proposalId, msg.sender);
    }

    /// @notice Replace the guardian set + threshold for the calling account.
    ///         Callable only in the account's own execution context (a
    ///         UserOp self-call or a call made by the account), since the
    ///         config is keyed by msg.sender. In-flight proposals keep their
    ///         recorded approvals; new approvals from removed guardians are
    ///         rejected by `approve` via the updated set.
    function updateGuardians(address[] calldata newGuardians, uint256 newThreshold) external {
        Config storage config = _configs[msg.sender];
        if (config.admin == address(0)) revert NotInstalled();
        if (newThreshold == 0 || newThreshold > newGuardians.length) revert InvalidConfig();
        for (uint256 i = 0; i < config.guardians.length; i++) {
            delete isGuardian[msg.sender][config.guardians[i]];
        }
        delete config.guardians;
        config.threshold = newThreshold;
        for (uint256 i = 0; i < newGuardians.length; i++) {
            address guardian = newGuardians[i];
            if (guardian == address(0) || isGuardian[msg.sender][guardian]) revert InvalidConfig();
            isGuardian[msg.sender][guardian] = true;
            config.guardians.push(guardian);
        }
        emit GuardiansUpdated(msg.sender, newGuardians.length, newThreshold);
    }

    function _proposalsOrRevert(address account, bytes32 proposalId) internal view returns (Proposal storage) {
        if (_configs[account].admin == address(0)) revert NotInstalled();
        Proposal storage proposal = proposals[account][proposalId];
        if (proposal.proposedAt == 0) revert ProposalNotFound();
        return proposal;
    }

    function _activeProposal(address account, bytes32 proposalId) internal view returns (Proposal storage) {
        Proposal storage proposal = _proposalsOrRevert(account, proposalId);
        if (proposal.cancelled || proposal.executed) revert ProposalInactive();
        return proposal;
    }

    // ---- Kernel validation ---------------------------------------------------------
    /// @dev Signature format: abi.encode(address signer, uint256 proposalId, bytes guardianSig)
    ///      where guardianSig is an ECDSA signature over the userOpHash by an
    ///      approving guardian. The only permitted execution is the rotation
    ///      `changeRootValidator` self-call for the ready proposal. On success
    ///      the proposal is marked executed during validation.
    function validateUserOp(PackedUserOperation calldata userOp, bytes32 userOpHash)
        external
        payable
        returns (uint256)
    {
        address account = msg.sender;
        Config storage config = _configs[account];
        if (config.admin == address(0)) return 1;

        address signer;
        uint256 proposalIdRaw;
        bytes memory guardianSig;
        try this.decodeGuardianSignature(userOp.signature) returns (address s, uint256 p, bytes memory g) {
            signer = s;
            proposalIdRaw = p;
            guardianSig = g;
        } catch {
            return 1;
        }
        bytes32 proposalId = bytes32(proposalIdRaw);
        Proposal storage proposal = proposals[account][proposalId];

        if (proposal.proposedAt == 0 || proposal.cancelled || proposal.executed || proposal.paused) return 1;
        if (proposal.approvals < config.threshold) return 1;
        if (block.timestamp < uint256(proposal.proposedAt) + uint256(config.timelockDelay)) return 1;
        if (!isGuardian[account][signer] || !hasApproved[account][proposalId][signer]) return 1;

        address recovered = _recover(userOpHash, guardianSig);
        if (recovered != signer) {
            recovered = _recover(_ethSignedMessageHash(userOpHash), guardianSig);
        }
        if (recovered != signer) return 1;

        if (!_isExpectedRotationCall(userOp.callData, account, config, proposal)) return 1;

        proposal.executed = true;
        emit RecoveryExecuted(account, proposalId, proposal.newOwner);
        return 0;
    }

    function decodeGuardianSignature(bytes calldata signature)
        external
        pure
        returns (address signer, uint256 proposalId, bytes memory guardianSig)
    {
        return abi.decode(signature, (address, uint256, bytes));
    }

    function _isExpectedRotationCall(
        bytes calldata callData,
        address account,
        Config storage config,
        Proposal storage proposal
    ) internal view returns (bool) {
        // Two legitimate encodings of the rotation self-call:
        //  a) direct: changeRootValidator(...) calldata (SDK encodeCalls
        //     returns single self-calls unwrapped), or
        //  b) wrapped: executeUserOp.selector || execute.selector ||
        //     abi.encode(ExecMode=0, target||value||rotationCall).
        if (callData.length < 4) return false;
        bytes4 selector = bytes4(callData[0:4]);
        bytes calldata rotationCall;
        if (selector == CHANGE_ROOT_SELECTOR) {
            rotationCall = callData;
        } else if (selector == EXECUTE_USER_OP_SELECTOR) {
            if (callData.length < 4 + 4 + 64 + 32) return false;
            bytes calldata inner = callData[4:];
            if (bytes4(inner[0:4]) != EXECUTE_SELECTOR) return false;
            bytes calldata args = inner[4:];
            if (bytes32(args[0:32]) != bytes32(0)) return false; // simple single, default exec type
            uint256 offset = uint256(bytes32(args[32:64]));
            if (offset + 32 > args.length) return false;
            bytes calldata lengthPrefixed = args[offset:];
            uint256 execLen = uint256(bytes32(lengthPrefixed[0:32]));
            if (32 + execLen > lengthPrefixed.length || execLen < 52) return false;
            bytes calldata executionCalldata = lengthPrefixed[32:32 + execLen];
            if (address(bytes20(executionCalldata[0:20])) != account) return false;
            if (uint256(bytes32(executionCalldata[20:52])) != 0) return false;
            rotationCall = executionCalldata[52:];
            if (rotationCall.length < 4) return false;
            if (bytes4(rotationCall[0:4]) != CHANGE_ROOT_SELECTOR) return false;
        } else {
            return false;
        }
        (bytes21 newRootValidator, address hook, bytes memory validatorData, bytes memory hookData) =
            abi.decode(rotationCall[4:], (bytes21, address, bytes, bytes));
        bytes21 expectedRoot = bytes21(abi.encodePacked(bytes1(0x01), config.rotationValidator)); // VALIDATION_TYPE_VALIDATOR
        if (newRootValidator != expectedRoot) return false;
        if (hook != address(1)) return false;
        if (hookData.length != 0) return false;
        if (validatorData.length != 20) return false;
        address rotationOwner;
        assembly {
            rotationOwner := shr(96, mload(add(validatorData, 0x20)))
        }
        if (rotationOwner != proposal.newOwner) return false;
        return true;
    }

    /// @dev Recovery validation never signs arbitrary messages.
    function isValidSignatureWithSender(address, bytes32, bytes calldata) external pure returns (bytes4) {
        return 0xffffffff;
    }

    // ---- signature recovery ------------------------------------------------------------
    function _recover(bytes32 digest, bytes memory signature) internal pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := mload(add(signature, 32))
            s := mload(add(signature, 64))
            v := byte(0, mload(add(signature, 96)))
        }
        if (v != 27 && v != 28) return address(0);
        // secp256k1n / 2 malleability bound
        if (uint256(s) > 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0) return address(0);
        return ecrecover(digest, v, r, s);
    }

    function _ethSignedMessageHash(bytes32 hash) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", hash));
    }
}
