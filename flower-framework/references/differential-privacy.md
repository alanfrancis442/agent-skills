# Differential Privacy in Flower

## Concepts

**Differential Privacy (DP)** guarantees that any analysis produces nearly identical
results whether or not any single individual's data is included — masking individual
contributions while preserving aggregate patterns.

Formal guarantee: a randomized mechanism M provides (ε, δ)-DP if for any two
neighboring datasets D₁ and D₂ differing by one record:

```
P[M(D₁) ∈ S] ≤ e^ε · P[M(D₂) ∈ S] + δ
```

- **ε (epsilon)** — privacy budget: lower = more private, less accurate
- **δ (delta)** — small probability that the ε bound doesn't hold
- Noise added is proportional to the *sensitivity* of the output

---

## Two DP approaches in Federated Learning

### Central DP (server-side / user-level)
The **server** clips client updates then adds Gaussian noise to the aggregated model.
Requires trust in the server. Better accuracy than local DP.

Steps per round:
1. Sample a random subset of clients
2. Each client trains locally and sends updates
3. Server clips each update's L2 norm to threshold S
4. Server adds Gaussian noise: σ = (noise_scale × S) / num_sampled_clients
5. Aggregated noisy model is broadcast

**Clipping variants:**
- **Fixed Clipping** — predefined threshold; any update exceeding it is scaled down
- **Adaptive Clipping** — threshold adjusts each round based on quantile of update norms (better when update distribution is unknown)

### Local DP (client-side)
Each **client** applies DP before sending anything. No trusted aggregator needed.
Lower accuracy than central DP but stronger privacy guarantees.

Two variants:
- Add noise to local updates before sending (noise scale: `σ = (Δ × √(2 log(1.25/δ))) / ε`)
- DP-SGD: clip and noise gradients *during* local training

---

## Flower DP API

### Central DP — server-side wrappers

```python
from flwr.serverapp.strategy import (
    DifferentialPrivacyServerSideFixedClipping,
    DifferentialPrivacyServerSideAdaptiveClipping,
)
from flwr.serverapp.strategy import FedAvg

# Fixed clipping
strategy = DifferentialPrivacyServerSideFixedClipping(
    strategy=FedAvg(...),
    noise_multiplier=1.0,       # σ scale; higher = more private
    clipping_norm=1.0,          # L2 norm threshold S
    num_sampled_clients=10,
)

# Adaptive clipping (adjusts threshold each round)
strategy = DifferentialPrivacyServerSideAdaptiveClipping(
    strategy=FedAvg(...),
    noise_multiplier=0.5,
    num_sampled_clients=10,
    initial_clipping_norm=0.1,
    target_clipped_quantile=0.5,    # fraction of clients expected to be clipped
)
```

### Central DP — client-side clipping mods (clip on client, noise on server)

```python
from flwr.clientapp.mod import fixedclipping_mod, adaptiveclipping_mod
from flwr.serverapp.strategy import (
    DifferentialPrivacyClientSideFixedClipping,
    DifferentialPrivacyClientSideAdaptiveClipping,
)

# Fixed — client clips, server adds noise
app = ClientApp(client_fn=client_fn, mods=[fixedclipping_mod])
strategy = DifferentialPrivacyClientSideFixedClipping(
    strategy=FedAvg(...),
    noise_multiplier=1.0,
    clipping_norm=1.0,
    num_sampled_clients=10,
)

# Adaptive — client clips adaptively, server adds noise and broadcasts new threshold
app = ClientApp(client_fn=client_fn, mods=[adaptiveclipping_mod])
strategy = DifferentialPrivacyClientSideAdaptiveClipping(
    strategy=FedAvg(...),
    noise_multiplier=0.5,
    num_sampled_clients=10,
)
```

### Local DP mod (client applies full DP locally)

```python
from flwr.clientapp.mod import LocalDpMod

app = ClientApp(
    client_fn=client_fn,
    mods=[LocalDpMod(
        clipping_norm=1.0,
        sensitivity=1.0,
        epsilon=1.0,
        delta=1e-5,
    )],
)
```

---

## Trade-offs summary

| | Central DP | Local DP |
|---|---|---|
| Who adds noise | Server | Each client |
| Trust required | Trusted server | No trusted party needed |
| Accuracy | Higher | Lower |
| Privacy guarantee | User-level | Stronger individual |
