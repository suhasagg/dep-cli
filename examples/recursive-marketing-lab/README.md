# Recursive optimization reference example

Synthetic educational campaign simulator. Policies select one communication channel or no communication per segment. Consent and channel eligibility are applied before scoring. The objective is simulated expected response less a cost penalty. The simulator is not a validated causal model, does not use AEP credentials and does not deploy or launch campaigns.

## Run locally

Requires Node.js 18+; no dependencies, network, or credentials.

```sh
node examples/recursive-marketing-lab/demo.mjs
node examples/recursive-marketing-lab/test.mjs
```

## Algorithm

A bounded hill-climbing search tests candidate policies against training fixtures. Every operator is explored initially; subsequent selections use its mean observed improvement with seeded exploration. Constraints are checked before scoring. The untouched holdout is evaluated once after search; candidates must improve both training and holdout to be recommended. JSON output contains baseline, candidate, scores, operator learning history and approval requirement. The example does not apply any recommendation automatically. Fixture results demonstrate mechanics only, not real-world gains. Use fresh independent evaluation sets before real adoption.

## Scope

Standalone experimental example, no change to production runtime. Optional model adapters, persistent on-disk history across runs and live product integration are follow-up work. This is an adaptive search demonstration, not LLM retraining.
