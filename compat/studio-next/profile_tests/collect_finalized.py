import argparse
import json
from pathlib import Path

from gltest.fees.profile import FeeProfileCollector


def collect(directory, output):
    state = json.loads((directory / "authorised-run-state.json").read_text(encoding="utf-8"))
    contracts = {name: FeeProfileCollector() for name in ("counsel", "dissensus", "escalating")}
    withdrawal_budget = 0
    for job_id, job in state["jobs"].items():
        path = directory / f"live-{job_id}.json"
        if not path.is_file():
            continue
        receipt = json.loads(path.read_text(encoding="utf-8"))
        if receipt.get("statusName", receipt.get("status")) != "FINALIZED" or receipt.get("hash") != job["hash"]:
            raise ValueError(f"Unverified final receipt for {job_id}")
        fees = receipt.get("fees")
        if not fees or int(fees["deposit"]) != int(job["quote"]) or int(fees["userValue"]) != int(job.get("payable", 0)):
            raise ValueError(f"Fee deposit or payable value does not match {job_id}")
        if job_id in contracts:
            if receipt.get("txExecutionResultName") != "FINISHED_WITH_RETURN":
                raise ValueError(f"Deployment failed for {job_id}")
            contracts[job_id].record_deploy(receipt)
        else:
            contracts[job["contract"]].record_method(job["method"], receipt)
            if job_id == "escalating-treasury" and receipt.get("txExecutionResultName") == "FINISHED_WITH_RETURN":
                withdrawal_budget = int(fees["distribution"]["totalMessageFees"])

    for name, collector in contracts.items():
        if collector.has_observations():
            path = output / f"{name}-fee-profile.json"
            profile = collector.write(path, network="studio_devnet", chain_id=61997, headroom=1.25)
            if name == "escalating" and withdrawal_budget:
                withdrawal = profile["methods"]["withdraw_treasury"]
                withdrawal["totalMessageFees"] = str(max(int(withdrawal["totalMessageFees"]), withdrawal_budget))
                path.write_text(json.dumps(profile, indent=2) + "\n", encoding="utf-8")
            print(name, ", ".join(profile["methods"]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Aggregate fee allocations from finalized Studio-dev receipts.")
    parser.add_argument("receipt_directory", type=Path)
    parser.add_argument("output_directory", type=Path)
    args = parser.parse_args()
    collect(args.receipt_directory, args.output_directory)
