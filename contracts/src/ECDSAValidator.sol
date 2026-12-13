// SPDX-License-Identifier: MIT
pragma solidity ^0.8.23;

import {PackedUserOperation} from "./GuardianRecoveryValidator.sol";

/// @title ECDSAValidator (minimal canonical-compatible implementation)
/// @notice Behavior-compatible clone of ZeroDev's ECDSAValidator (Kernel
///         v3.3) used as the guardian-recovery rotation target: a fresh
///         instance is deployed per recovery so `changeRootValidator` can
///         install it as the new root with a new owner. Owner storage is
///         keyed by account, exactly like the canonical validator.
contract ECDSAValidator {
    mapping(address => address) public ecdsaValidatorStorageOwner;

    event OwnerRegistered(address indexed kernel, address indexed owner);

    function onInstall(bytes calldata data) external payable {
        address owner = address(bytes20(data[0:20]));
        ecdsaValidatorStorageOwner[msg.sender] = owner;
        emit OwnerRegistered(msg.sender, owner);
    }

    function onUninstall(bytes calldata) external payable {
        delete ecdsaValidatorStorageOwner[msg.sender];
    }

    function isModuleType(uint256 moduleType) external pure returns (bool) {
        return moduleType == 1 || moduleType == 4; // VALIDATOR || HOOK
    }

    function isInitialized(address account) external view returns (bool) {
        return ecdsaValidatorStorageOwner[account] != address(0);
    }

    function validateUserOp(PackedUserOperation calldata userOp, bytes32 userOpHash)
        external
        payable
        returns (uint256)
    {
        address owner = ecdsaValidatorStorageOwner[msg.sender];
        if (owner == _recover(userOpHash, userOp.signature)) return 0;
        if (owner == _recover(_ethSignedMessageHash(userOpHash), userOp.signature)) return 0;
        return 1;
    }

    function isValidSignatureWithSender(address, bytes32 hash, bytes calldata signature)
        external
        view
        returns (bytes4)
    {
        address owner = ecdsaValidatorStorageOwner[msg.sender];
        if (owner == _recover(hash, signature)) return 0x1626ba7e;
        if (owner == _recover(_ethSignedMessageHash(hash), signature)) return 0x1626ba7e;
        return 0xffffffff;
    }

    /// @dev Root-validator hook pre-check: only the owner may act directly.
    function preCheck(address msgSender, uint256, bytes calldata) external view returns (bytes memory) {
        require(msgSender == ecdsaValidatorStorageOwner[msg.sender], "ECDSAValidator: sender is not owner");
        return bytes("");
    }

    function postCheck(bytes calldata, bool, bytes calldata) external payable {}

    function _recover(bytes32 digest, bytes calldata signature) internal pure returns (address) {
        if (signature.length != 65) return address(0);
        bytes32 r = bytes32(signature[0:32]);
        bytes32 s = bytes32(signature[32:64]);
        uint8 v = uint8(signature[64]);
        if (v != 27 && v != 28) return address(0);
        if (uint256(s) > 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0) return address(0);
        return ecrecover(digest, v, r, s);
    }

    function _ethSignedMessageHash(bytes32 hash) internal pure returns (bytes32) {
        return keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", hash));
    }
}
