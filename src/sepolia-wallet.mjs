export function capSettlementWrite(wallet, reader, maxFee, recordSubmission) {
  let started = false;

  return wallet.extend(() => ({
    async writeContract(request) {
      if (started) throw new Error('Expected one reserved write for this settlement action.');
      started = true;
      if (BigInt(request.value ?? 0) !== 0n) throw new Error('Sepolia settlement actions use zero native value.');

      const [estimate, fees] = await Promise.all([
        reader.estimateContractGas({ ...request, account: wallet.account }),
        reader.estimateFeesPerGas(),
      ]);
      const gas = (estimate * 120n + 99n) / 100n;
      if (gas * fees.maxFeePerGas > maxFee) throw new Error('Estimated gas exceeds the confirmed Sepolia cap.');

      const hash = await wallet.writeContract({ ...request, ...fees, gas });
      await recordSubmission(hash);
      return hash;
    },
  }));
}
