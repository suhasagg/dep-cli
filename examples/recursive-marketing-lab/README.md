# Consent-aware channel policy search on the lab sample data

Reference example for lab exercises. It reads the relational sample data that the AJO pack uploads and searches for the contact channel (`none`, `email` or `sms`) per plan that reaches the most order value, contacting a customer only on a channel their record opts in to. It makes no Adobe API calls, needs no credentials, and does not deploy or launch anything.

## Input

`labData.mjs` takes the file locations from `industry/<vertical>/relational/data-load.yaml`, the same config the CLI uses for the DLZ upload, and joins three tables:

| Table | Columns used |
|---|---|
| `customer_account` | `customer_id`, `plan_id`, `email_optin`, `sms_optin` (blank counts as not opted in) |
| `order` | `customer_id`, `order_total`, `order_status` (cancelled orders are left out) |
| `plan_lookup` | `plan_id`, `plan_name` |

Customers are split into training and holdout sets by a hash of `customer_id`.

## Run

From the repository root, after `npm ci`:

```sh
node examples/recursive-marketing-lab/demo.mjs telecom
node examples/recursive-marketing-lab/test.mjs
```

## What the score means

The score is the mean, per customer, of the order value of the customers the policy can contact, less a contact cost. The contact cost (`CONTACT_COST` in `optimizer.mjs`) is an assumption, not lab data. The sample data holds fictional customers and no campaign responses, so the score measures reach under consent, not the effect of a message. The output is a worked exercise, not a recommendation for a real campaign.

## Algorithm

A bounded hill-climbing search tests candidate policies against the training set. Every operator is tried once; later selections use its mean observed improvement with seeded exploration. The holdout set is evaluated once after the search. `improved` is true only when the candidate beats the baseline (email for every plan) on both sets, so a policy that only fits the training customers is reported with `improved: false`. JSON output contains the baseline, candidate, scores, operator history and `approvalRequired: true`; nothing is applied.

The tests check exact results on rows they define themselves, and check the shipped sample data only for invariants.

## Scope

No change to the CLI runtime or menus. Reading audiences from a sandbox and using measured journey outcomes in place of order value are follow-up work.
