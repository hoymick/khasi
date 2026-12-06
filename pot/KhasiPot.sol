// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title Khasi Community Pot
/// @notice A pot of OKB on X Layer that only Khasi's membership chip can pay out of.
///         Anyone can fund it. A member claims by listing the TapeOut circuits they own: the pot
///         checks each one on X Layer, counts them, and asks circuit 13.2.101 (MEMBER / VIP) to decide.
///         MEMBER claims 2% of the pot, VIP claims 5%. One claim per wallet per week, and each circuit
///         counts for one claim per week, so moving circuits between wallets doesn't pay twice.
///         There is no owner and no admin: nobody can withdraw except through the chip.
interface ITapeOutFactory {
    function cpuCount() external view returns (uint256);
    function cpuAt(uint256 index) external view returns (address);
}
interface ITapeOutProcessor {
    function ownerOf(uint256 id) external view returns (address);
    function eval(uint256 id, bytes calldata input) external view returns (bytes memory);
}

contract KhasiPot {
    ITapeOutFactory public constant FACTORY = ITapeOutFactory(0x1f09DAeFA827f02CBb40967cc91b259763760761);
    ITapeOutProcessor public constant CHIP_PROCESSOR = ITapeOutProcessor(0x73153e5fd2Acac604D49d6ca9fea27b750718F22);
    uint256 public constant CHIP_ID = 13; // Khasi Membership, 13.2.101: input = circuits held (cap 255), out bit0 MEMBER, bit1 VIP
    uint256 public constant EPOCH = 7 days;
    uint256 public constant MEMBER_BPS = 200; // 2%
    uint256 public constant VIP_BPS = 500;    // 5%
    uint256 public constant MAX_LIST = 64;

    mapping(address => uint256) public lastClaimEpoch;            // epoch + 1 of the wallet's last claim
    mapping(bytes32 => uint256) public circuitUsedEpoch;          // keccak(processor, id) -> epoch + 1

    event Funded(address indexed from, uint256 amount);
    event Claimed(address indexed member, uint256 circuits, bool vip, uint256 amount, uint256 epoch);

    error NothingToClaim();
    error AlreadyClaimed();
    error BadList();
    error NotYourCircuit(address processor, uint256 id);
    error NotAProcessor(uint256 index);
    error CircuitAlreadyCounted(address processor, uint256 id);
    error NotAMember(uint256 circuits);
    error PayoutFailed();

    receive() external payable { emit Funded(msg.sender, msg.value); }
    function fund() external payable { emit Funded(msg.sender, msg.value); }

    function epoch() public view returns (uint256) { return block.timestamp / EPOCH; }

    /// @notice Ask the chip what it says for `circuits` held. Anyone can call this.
    function decide(uint256 circuits) public view returns (bool member, bool vip) {
        uint256 n = circuits > 255 ? 255 : circuits;
        bytes memory input = new bytes(1);
        input[0] = bytes1(uint8(n));
        bytes memory out = CHIP_PROCESSOR.eval(CHIP_ID, input);
        uint8 b = out.length > 0 ? uint8(out[0]) : 0;
        return (b & 1 == 1, b & 2 == 2);
    }

    /// @notice What a claim would pay right now for a member or VIP.
    function share(bool vip) public view returns (uint256) {
        return address(this).balance * (vip ? VIP_BPS : MEMBER_BPS) / 10_000;
    }

    /// @param cpuIndex factory index of each circuit's processor (so the pot can check it is a real TapeOut processor)
    /// @param ids      circuit IDs on those processors, all owned by the caller
    function claim(uint256[] calldata cpuIndex, uint256[] calldata ids) external {
        uint256 n = ids.length;
        if (n == 0 || n != cpuIndex.length || n > MAX_LIST) revert BadList();
        uint256 e = epoch();
        if (lastClaimEpoch[msg.sender] == e + 1) revert AlreadyClaimed();
        uint256 count = FACTORY.cpuCount();
        for (uint256 i = 0; i < n; i++) {
            if (cpuIndex[i] >= count) revert NotAProcessor(cpuIndex[i]);
            address p = FACTORY.cpuAt(cpuIndex[i]);
            if (ITapeOutProcessor(p).ownerOf(ids[i]) != msg.sender) revert NotYourCircuit(p, ids[i]);
            bytes32 key = keccak256(abi.encode(p, ids[i]));
            if (circuitUsedEpoch[key] == e + 1) revert CircuitAlreadyCounted(p, ids[i]); // also rejects duplicates in the list
            circuitUsedEpoch[key] = e + 1;
        }
        (bool member, bool vip) = decide(n);
        if (!member) revert NotAMember(n);
        uint256 amount = share(vip);
        if (amount == 0) revert NothingToClaim();
        lastClaimEpoch[msg.sender] = e + 1;
        emit Claimed(msg.sender, n, vip, amount, e);
        (bool ok, ) = msg.sender.call{value: amount}("");
        if (!ok) revert PayoutFailed();
    }
}
