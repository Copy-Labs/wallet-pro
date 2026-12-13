// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import {GuardianRecoveryValidator, PackedUserOperation} from "../src/GuardianRecoveryValidator.sol";
import {ECDSAValidator} from "../src/ECDSAValidator.sol";

interface Vm {
    function warp(uint256) external;
    function prank(address) external;
    function addr(uint256) external returns (address);
    function sign(uint256, bytes32) external returns (uint8, bytes32, bytes32);
    function expectRevert() external;
}

/// @dev Minimal Kernel stand-in recording changeRootValidator calls.
contract MockKernel {
    bytes21 public root;
    uint32 public nonce = 7;
    uint256 public changeRootCalls;
    bytes21 public lastRoot;
    address public lastHook;
    bytes public lastValidatorData;

    constructor(bytes21 initialRoot) {
        root = initialRoot;
    }

    function rootValidator() external view returns (bytes21) {
        return root;
    }

    function currentNonce() external view returns (uint32) {
        return nonce;
    }

    function changeRootValidator(bytes21 newRoot, address hook, bytes calldata data, bytes calldata) external {
        changeRootCalls++;
        lastRoot = newRoot;
        lastHook = hook;
        lastValidatorData = data;
        root = newRoot;
    }
}

contract GuardianRecoveryValidatorTest {
    Vm internal vm = Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D);

    uint256 internal constant ADMIN_PK = 0xA11CE;
    uint256 internal constant G1_PK = 0xB1;
    uint256 internal constant G2_PK = 0xB2;
    uint256 internal constant G3_PK = 0xB3;
    uint256 internal constant NEW_OWNER_PK = 0xC1;
    uint64 internal constant DELAY = 2 days;

    GuardianRecoveryValidator internal validator;
    ECDSAValidator internal rotationValidator;
    MockKernel internal kernel;
    address internal admin;
    address internal g1;
    address internal g2;
    address internal g3;
    address internal newOwner;
    bytes21 internal newRootVId;

    function setUp() public {
        validator = new GuardianRecoveryValidator();
        rotationValidator = new ECDSAValidator();
        admin = vm.addr(ADMIN_PK);
        g1 = vm.addr(G1_PK);
        g2 = vm.addr(G2_PK);
        g3 = vm.addr(G3_PK);
        newOwner = vm.addr(NEW_OWNER_PK);
        bytes21 oldRoot = bytes21(abi.encodePacked(bytes1(0x00), address(0x1234)));
        kernel = new MockKernel(oldRoot);
        newRootVId = bytes21(abi.encodePacked(bytes1(0x01), address(rotationValidator)));

        address[] memory guardians = new address[](3);
        guardians[0] = g1;
        guardians[1] = g2;
        guardians[2] = g3;
        bytes memory enableData = abi.encode(admin, address(rotationValidator), DELAY, uint256(2), guardians);
        vm.prank(address(kernel));
        validator.onInstall(enableData);
    }

    // ---- helpers ----------------------------------------------------------
    function _sign(uint256 pk, bytes32 digest) internal returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _propose(address owner, bytes32 salt) internal returns (bytes32 id) {
        id = validator.propose(
            address(kernel), owner, salt, _sign(G1_PK, validator.proposalDigest(address(kernel), owner, salt))
        );
    }

    function _approve(bytes32 id, uint256 pk) internal {
        validator.approve(address(kernel), id, _sign(pk, validator.approveDigest(address(kernel), id)));
    }

    function _rotationCallData(address targetOwner) internal view returns (bytes memory) {
        bytes memory rotationCall = abi.encodeWithSelector(
            bytes4(keccak256("changeRootValidator(bytes21,address,bytes,bytes)")),
            newRootVId,
            address(1),
            abi.encodePacked(targetOwner),
            bytes("")
        );
        bytes memory execData = abi.encodePacked(address(kernel), uint256(0), rotationCall);
        bytes memory inner = abi.encodeWithSelector(bytes4(keccak256("execute(bytes32,bytes)")), bytes32(0), execData);
        return abi.encodePacked(
            bytes4(keccak256("executeUserOp((address,uint256,bytes,bytes,bytes32,uint256,bytes32,bytes,bytes),bytes32)")),
            inner
        );
    }

    function _userOp(bytes memory callData, bytes32 proposalId, uint256 signerPk, bytes32 userOpHash) internal returns (PackedUserOperation memory) {
        address signer = vm.addr(signerPk);
        bytes memory sig = _sign(signerPk, userOpHash);
        PackedUserOperation memory op;
        op.sender = address(kernel);
        op.callData = callData;
        op.signature = abi.encode(signer, uint256(proposalId), sig);
        return op;
    }

    function _validate(PackedUserOperation memory op, bytes32 hash) internal returns (uint256) {
        vm.prank(address(kernel));
        return validator.validateUserOp(op, hash);
    }

    // ---- tests --------------------------------------------------------------
    function testProposeApproveAndExecuteAfterTimelock() public {
        bytes32 salt = keccak256("s1");
        bytes32 id = _propose(newOwner, salt);
        _approve(id, G2_PK);
        vm.warp(block.timestamp + DELAY + 1);

        bytes32 hash = keccak256("userop1");
        PackedUserOperation memory op = _userOp(_rotationCallData(newOwner), id, G1_PK, hash);
        require(_validate(op, hash) == 0, "expected validation success");

        (, , , , , , , bool executed) = validator.proposals(address(kernel), id);
        require(executed, "proposal not marked executed");

        // second execution attempt must fail (already executed)
        bytes32 hash2 = keccak256("userop2");
        PackedUserOperation memory op2 = _userOp(_rotationCallData(newOwner), id, G1_PK, hash2);
        require(_validate(op2, hash2) == 1, "replay must fail validation");
    }

    function testTimelockNotReached() public {
        bytes32 id = _propose(newOwner, keccak256("s2"));
        _approve(id, G2_PK);
        vm.warp(block.timestamp + DELAY - 1);
        bytes32 hash = keccak256("userop-early");
        PackedUserOperation memory op = _userOp(_rotationCallData(newOwner), id, G1_PK, hash);
        require(_validate(op, hash) == 1, "early execution must fail");
    }

    function testGuardianPauseBlocksExecution() public {
        bytes32 id = _propose(newOwner, keccak256("s3"));
        _approve(id, G2_PK);
        validator.pause(address(kernel), id, _sign(G3_PK, validator.pauseDigest(address(kernel), id)));
        vm.warp(block.timestamp + DELAY + 1);
        bytes32 hash = keccak256("userop-paused");
        PackedUserOperation memory op = _userOp(_rotationCallData(newOwner), id, G1_PK, hash);
        require(_validate(op, hash) == 1, "paused proposal must fail");

        // pause may be used only once (compute sig before expectRevert so the
        // cheatcode call itself does not consume the expectation)
        bytes memory pauseSig = _sign(G2_PK, validator.pauseDigest(address(kernel), id));
        vm.expectRevert();
        validator.pause(address(kernel), id, pauseSig);
    }

    function testAdminCancelBlocksExecution() public {
        bytes32 id = _propose(newOwner, keccak256("s4"));
        _approve(id, G2_PK);
        validator.cancel(address(kernel), id, _sign(ADMIN_PK, validator.cancelDigest(address(kernel), id)));
        vm.warp(block.timestamp + DELAY + 1);
        bytes32 hash = keccak256("userop-cancelled");
        PackedUserOperation memory op = _userOp(_rotationCallData(newOwner), id, G1_PK, hash);
        require(_validate(op, hash) == 1, "cancelled proposal must fail");
    }

    function testNonGuardianCannotPropose() public {
        bytes32 salt = keccak256("s5");
        bytes memory sig = _sign(0xBAD, validator.proposalDigest(address(kernel), newOwner, salt));
        vm.expectRevert();
        validator.propose(address(kernel), newOwner, salt, sig);
    }

    function testDoubleApproveReverts() public {
        bytes32 id = _propose(newOwner, keccak256("s6"));
        _approve(id, G2_PK);
        bytes memory sig = _sign(G2_PK, validator.approveDigest(address(kernel), id));
        vm.expectRevert();
        validator.approve(address(kernel), id, sig);
    }

    function testWrongRotationTargetRejected() public {
        bytes32 id = _propose(newOwner, keccak256("s7"));
        _approve(id, G2_PK);
        vm.warp(block.timestamp + DELAY + 1);
        // callData rotates to a different owner than the approved proposal
        address impostor = vm.addr(0xBAD);
        bytes32 hash = keccak256("userop-wrong");
        PackedUserOperation memory op = _userOp(_rotationCallData(impostor), id, G1_PK, hash);
        require(_validate(op, hash) == 1, "mismatched rotation target must fail");
    }

    function testUpdateGuardiansRotatesSet() public {
        address g4 = vm.addr(0xB4);
        address[] memory updated = new address[](2);
        updated[0] = g3;
        updated[1] = g4;
        vm.prank(address(kernel));
        validator.updateGuardians(updated, 1);

        // Removed guardian can no longer propose; new guardian can.
        bytes32 salt = keccak256("s9");
        bytes memory badSig = _sign(G1_PK, validator.proposalDigest(address(kernel), newOwner, salt));
        vm.expectRevert();
        validator.propose(address(kernel), newOwner, salt, badSig);

        bytes memory goodSig = _sign(0xB4, validator.proposalDigest(address(kernel), newOwner, salt));
        bytes32 id = validator.propose(address(kernel), newOwner, salt, goodSig);
        (,,, uint32 approvals, bool paused,,,) = validator.proposals(address(kernel), id);
        require(approvals == 1 && !paused, "new guardian proposal not recorded");

        // Threshold 1: the single approval is enough after the timelock.
        vm.warp(block.timestamp + DELAY + 1);
        bytes32 hash = keccak256("userop-updated");
        PackedUserOperation memory op = _userOp(_rotationCallData(newOwner), id, 0xB4, hash);
        require(_validate(op, hash) == 0, "updated-set execution must validate");
    }

    function testUpdateGuardiansRejectsZeroThreshold() public {
        address[] memory updated = new address[](1);
        updated[0] = g1;
        vm.prank(address(kernel));
        vm.expectRevert();
        validator.updateGuardians(updated, 0);
    }

    function testThresholdNotMet() public {
        bytes32 id = _propose(newOwner, keccak256("s8"));
        vm.warp(block.timestamp + DELAY + 1);
        bytes32 hash = keccak256("userop-threshold");
        PackedUserOperation memory op = _userOp(_rotationCallData(newOwner), id, G1_PK, hash);
        require(_validate(op, hash) == 1, "below-threshold proposal must fail");
    }
}
