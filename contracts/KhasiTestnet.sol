// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Testnet-only reward escrow and faucet token. Never accepts mainnet deployment.
/// @dev Private gifts restrict redemption, not visibility: all metadata is public onchain.
contract KhasiTestnet {
    string public constant name = "Khasi Test Token";
    string public constant symbol = "tKHASI";
    uint8 public constant decimals = 18;
    uint256 public totalSupply;
    uint256 public constant FAUCET_AMOUNT = 1000 ether;
    uint256 public constant FAUCET_COOLDOWN = 1 hours;
    uint256 public constant MAX_CAMPAIGNS_PER_PAGE = 30;
    bytes32 public constant APP_ID = keccak256("KHASI_TESTNET_V1");
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    mapping(address => uint256) public nextFaucetAt;
    struct Campaign {
        address creator;
        address recipient;
        uint256 amount;
        uint32 count;
        uint32 claimed;
        uint64 expires;
        bool nativeToken;
        bool withdrawn;
        uint8 theme;
        string title;
        string message;
    }
    Campaign[] private campaigns;
    mapping(uint256 => mapping(address => bool)) public hasClaimed;
    uint256 private locked = 1;
    uint256 public reservedNative;
    uint256 public reservedTokens;
    event Transfer(address indexed from, address indexed to, uint256 value);
    event Approval(address indexed owner, address indexed spender, uint256 value);
    event CampaignCreated(uint256 indexed id, address indexed creator, address indexed recipient, uint256 total);
    event RewardClaimed(uint256 indexed id, address indexed recipient, uint256 amount);
    event RemainderWithdrawn(uint256 indexed id, address indexed creator, uint256 amount);
    error Invalid(); error NotAllowed(); error Unavailable(); error InsufficientBalance(); error TransferFailed();
    modifier nonReentrant(){ if(locked != 1) revert NotAllowed(); locked = 2; _; locked = 1; }
    constructor(){ if(block.chainid != 1952 && block.chainid != 31337) revert NotAllowed(); }
    function faucet() external {
        if(block.timestamp < nextFaucetAt[msg.sender]) revert Unavailable();
        nextFaucetAt[msg.sender] = block.timestamp + FAUCET_COOLDOWN;
        totalSupply += FAUCET_AMOUNT; balanceOf[msg.sender] += FAUCET_AMOUNT;
        emit Transfer(address(0), msg.sender, FAUCET_AMOUNT);
    }
    function transfer(address to, uint256 value) external returns(bool){ _transfer(msg.sender,to,value);return true; }
    function approve(address spender,uint256 value) external returns(bool){allowance[msg.sender][spender]=value;emit Approval(msg.sender,spender,value);return true;}
    function transferFrom(address from,address to,uint256 value) external returns(bool){uint256 a=allowance[from][msg.sender];if(a<value)revert InsufficientBalance();if(a!=type(uint256).max){allowance[from][msg.sender]=a-value;emit Approval(from,msg.sender,a-value);}_transfer(from,to,value);return true;}
    function _transfer(address from,address to,uint256 value) private {if(to==address(0))revert Invalid();if(balanceOf[from]<value)revert InsufficientBalance();balanceOf[from]-=value;balanceOf[to]+=value;emit Transfer(from,to,value);}
    function createCampaign(address recipient,uint256 amount,uint32 count,uint64 expires,bool nativeToken,uint8 theme,string calldata title,string calldata message) external payable nonReentrant returns(uint256 id){
        if(amount==0||count==0||count>10000||expires<=block.timestamp||expires>block.timestamp+90 days||theme>2||bytes(title).length==0||bytes(title).length>200||bytes(message).length>1200||(recipient!=address(0)&&count!=1))revert Invalid();
        uint256 total=amount*count;
        if(nativeToken){if(msg.value!=total)revert Invalid();reservedNative+=total;}
        else {if(msg.value!=0)revert Invalid();_transfer(msg.sender,address(this),total);reservedTokens+=total;}
        id=campaigns.length;campaigns.push(Campaign(msg.sender,recipient,amount,count,0,expires,nativeToken,false,theme,title,message));
        emit CampaignCreated(id,msg.sender,recipient,total);
    }
    function claim(uint256 id) external nonReentrant {
        if(id>=campaigns.length)revert Invalid();Campaign storage c=campaigns[id];
        if(block.timestamp>=c.expires||c.withdrawn||c.claimed>=c.count||hasClaimed[id][msg.sender])revert Unavailable();
        if(c.recipient!=address(0)&&c.recipient!=msg.sender)revert NotAllowed();
        hasClaimed[id][msg.sender]=true;c.claimed++;
        if(c.nativeToken){reservedNative-=c.amount;(bool ok,)=payable(msg.sender).call{value:c.amount}("");if(!ok)revert TransferFailed();}
        else {reservedTokens-=c.amount;_transfer(address(this),msg.sender,c.amount);}
        emit RewardClaimed(id,msg.sender,c.amount);
    }
    function withdrawRemainder(uint256 id) external nonReentrant {
        if(id>=campaigns.length)revert Invalid();Campaign storage c=campaigns[id];
        if(msg.sender!=c.creator)revert NotAllowed();if(block.timestamp<c.expires||c.withdrawn)revert Unavailable();
        c.withdrawn=true;uint256 value=c.amount*(c.count-c.claimed);
        if(c.nativeToken){reservedNative-=value;(bool ok,)=payable(msg.sender).call{value:value}("");if(!ok)revert TransferFailed();}
        else {reservedTokens-=value;_transfer(address(this),msg.sender,value);}
        emit RemainderWithdrawn(id,msg.sender,value);
    }
    function campaignCount() external view returns(uint256){return campaigns.length;}
    function getCampaign(uint256 id) external view returns(Campaign memory){if(id>=campaigns.length)revert Invalid();return campaigns[id];}
    function getCampaigns(uint256 offset,uint256 limit) external view returns(Campaign[] memory list){if(limit>MAX_CAMPAIGNS_PER_PAGE)revert Invalid();if(offset>=campaigns.length)return new Campaign[](0);uint256 n=campaigns.length-offset;if(n>limit)n=limit;list=new Campaign[](n);for(uint256 i=0;i<n;i++)list[i]=campaigns[offset+i];}
}
