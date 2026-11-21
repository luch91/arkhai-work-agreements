import json
import os
from hashlib import sha256

import pytest
from eth_account import Account
from gltest import get_contract_factory, get_gl_client
from gltest.assertions import tx_execution_failed, tx_execution_succeeded
from gltest.utils import extract_contract_address


def record_finalized(receipt):
    state = (receipt.get("lifecycle") or {}).get("state")
    status = receipt.get("status_name", receipt.get("status"))
    assert state == "finalized" or str(status).upper() == "FINALIZED"
    fee_accounting = receipt.get("fees") or receipt.get("fee_accounting")
    if not fee_accounting:
        consensus = receipt.get("consensus_data") or {}
        leader = consensus.get("leader_receipt") or {}
        if isinstance(leader, list) and leader:
            leader = leader[0]
        fee_accounting = leader.get("fee_accounting")
    print("transaction", receipt.get("hash", receipt.get("txId")))
    if fee_accounting:
        print("fee accounting", json.dumps(fee_accounting, default=str))


@pytest.fixture(scope="session")
def submit():
    if os.getenv("STUDIO_NEXT_RUN_FEE_TESTS") != "1":
        pytest.skip("Studio-dev profiling requires explicit fee authorisation.")

    account = Account.from_key(os.environ["STUDIO_NEXT_OPERATOR_KEY"])
    budget = int(os.environ["STUDIO_NEXT_TEST_BUDGET"])
    client = get_gl_client()
    assert client.chain.id == 61997
    options = json.loads(os.environ.get("STUDIO_NEXT_PROFILE_OPTIONS", "{}"))

    def fee_quote(value=0):
        nonlocal budget
        assert value >= 0
        estimate = client.estimate_transaction_fees(options)
        fee_value = int(estimate["feeValue"])
        if fee_value < 0 or fee_value + value > budget:
            pytest.fail("Live fee and payable value exceed this test run's authorised budget.")
        budget -= fee_value + value
        return {"distribution": estimate["distribution"], "feeValue": estimate["feeValue"]}

    def deploy(name, args=None):
        factory = get_contract_factory(contract_file_path=f"{name}.py")
        receipt = factory.deploy_contract_tx(args=args, account=account, fees=fee_quote(), wait_until="finalized")
        assert tx_execution_succeeded(receipt)
        print("deployment", name)
        record_finalized(receipt)
        return factory.build_contract(extract_contract_address(receipt), account=account)

    def write(method, *, value=0, success=True, await_children=False):
        receipt = method.transact(value=value, fees=fee_quote(value), wait_until="finalized",
                                  wait_triggered_transactions=await_children)
        assert (tx_execution_succeeded if success else tx_execution_failed)(receipt)
        record_finalized(receipt)
        return receipt

    return deploy, write


def assessment_question():
    return ("An order API must create one order for concurrent requests sharing an idempotency key. "
            "Agent B cites a green sequential test. Agent A reports that the concurrency assertion failed. "
            "Does a passing sequential test alone establish that the concurrency criterion is satisfied?")


def assess_dissensus(submit):
    deploy, write = submit
    oracle = deploy("dissensus_oracle")
    print("address", oracle.address)
    question = assessment_question()
    write(oracle.resolve(args=[question]))
    assert oracle.count().call() == 1
    record = json.loads(oracle.get(args=[0]).call())
    assert record["question"] == question
    assert 0 <= record["dissensus_milli"] <= 1000
    assert oracle.is_contested(args=[0]).call() is record["contested"]
    return record


def assess_escalating(submit):
    deploy, write = submit
    contract = deploy("escalating_verdict", [1, 2])
    print("address", contract.address)
    question = "Does the sentence 'one request created one order' describe one order?"
    write(contract.open_dispute(args=[question]))
    write(contract.resolve(args=[0]))
    record = json.loads(contract.get(args=[0]).call())
    assert record["stake"] == 0
    assert record["tier"] == contract.tier_for_stake(args=[0]).call()
    assert record["verdict"].strip()
    return record


def adjudicate(submit, signals=None):
    scenario_url = os.getenv("STUDIO_NEXT_IDEMPOTENCY_EVIDENCE_URL")
    assert scenario_url and scenario_url.startswith("https://"), "Supply the pinned public idempotency evidence report."
    result = os.getenv("STUDIO_NEXT_IDEMPOTENCY_EXPECTED_VERDICT")
    assert result in {"approve", "reject", "undetermined"}, "Supply the expected verdict for the evidence case."
    deploy, write = submit
    supervisor = deploy("counsel_supervisor")
    print("address", supervisor.address)
    demand = "Same-key concurrent retries must persist one order, and the report must identify the exact tested revision."
    fulfilment = "Agent B cites passing sequential tests. Agent A disputes concurrency coverage."
    if signals is not None:
        fulfilment += " Advisory assessment signals: " + json.dumps(signals, separators=(",", ":"))

    def evaluate(references, expected):
        canonical = {
            "chainId": 11155111,
            "escrowUid": "0x" + "a" * 64,
            "fulfillmentUid": "0x" + "b" * 64,
            "demand": demand,
            "fulfillment": fulfilment,
            "evidenceReferences": references,
            "policyVersion": "counsel-1",
        }
        encoded = json.dumps(canonical, ensure_ascii=False, separators=(",", ":"))
        digest = "0x" + sha256(encoded.encode("utf-8")).hexdigest()
        args = [digest, canonical["chainId"], canonical["escrowUid"], canonical["fulfillmentUid"],
                demand, fulfilment, json.dumps(references, separators=(",", ":")), canonical["policyVersion"]]
        write(supervisor.evaluate(args=args))
        decision = json.loads(supervisor.get_decision(args=[digest]).call())
        assert decision["input_hash"] == digest
        assert decision["verdict"] == expected
        write(supervisor.evaluate(args=args), success=False)
        assert json.loads(supervisor.get_decision(args=[digest]).call()) == decision

    evaluate([scenario_url], result)
    evaluate([], "undetermined")


def test_dissensus_oracle(submit):
    assess_dissensus(submit)


def test_escalating_verdict(submit):
    assess_escalating(submit)


def test_escalating_verdict_external_message(submit):
    if os.getenv("STUDIO_NEXT_TEST_PAYABLE_BRANCH") != "1":
        pytest.skip("Authorise the payable treasury test separately.")
    deploy, write = submit
    contract = deploy("escalating_verdict", [1, 2])
    for index, value in enumerate([1, 2]):
        write(contract.open_dispute(args=["Does a two-item list contain two items?"]), value=value)
        write(contract.resolve(args=[index]))
        record = json.loads(contract.get(args=[index]).call())
        assert record["stake"] == value
        assert record["verdict"].strip()
    write(contract.withdraw_treasury(), await_children=True)
    write(contract.withdraw_treasury(), success=False)


def test_counsel_supervisor(submit):
    adjudicate(submit)


def test_api_idempotency_dispute(submit):
    signals = {"dissensus": assess_dissensus(submit), "escalating": assess_escalating(submit)}
    adjudicate(submit, signals)
