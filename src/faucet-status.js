export async function faucetStatus(rpc,contract,address){
  const [next,block]=await Promise.all([contract.nextFaucetAt(address),rpc.getBlock('latest')]);
  if(!block||!Number.isSafeInteger(Number(block.timestamp)))throw Error('Unable to read the testnet faucet status. Try again shortly.');
  const availableAt=Number(next),remaining=Math.max(0,availableAt-Number(block.timestamp));
  return{availableAt,remaining};
}
export const faucetWait=seconds=>seconds<60?`${Math.ceil(seconds)} sec`:`${Math.ceil(seconds/60)} min`;
