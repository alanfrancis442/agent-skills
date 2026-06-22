---
name: flower-framework
description: >
  Use whenever the user asks about federated learning with Flower (flwr), including
  writing ClientApp/ServerApp, choosing strategies (FedAvg, FedProx, etc.),
  running simulations, configuring resources, deploying federations, configuring
  pyproject.toml, using Differential Privacy or Secure Aggregation, or scaffolding
  new Flower projects. Trigger on: "flwr", "flower federated", "ClientApp",
  "ServerApp", "federated learning with flower", "flwr run", "SuperNode",
  "SuperLink", "FedAvg", or any mention of flower.ai docs.
---

# Flower Framework (flwr) — Reference Skill

Flower is a framework-agnostic federated learning library. A Flower App has:

- `task.py` — model + training/eval logic (no Flower imports required)
- `client_app.py` — defines `ClientApp` (what each node does per round)
- `server_app.py` — defines `ServerApp` (orchestrates rounds, holds strategy)
- `pyproject.toml` — wires everything together, holds config

**Two client APIs exist** — use the Message API (v1.28+) for new projects, NumPyClient for compatibility with older code. See `references/numpy-client-api.md` for the older pattern.

---

## Install

```bash
pip install -U "flwr[simulation]"   # core + simulation engine
pip install -U flwr-datasets         # federated dataset utilities
```

---

## Scaffold & run

```bash
flwr new                                  # interactive picker
flwr new @flwrlabs/quickstart-pytorch     # direct template
flwr run . --stream                       # run + stream logs
flwr run . --run-config "num-server-rounds=5 local-epochs=3"
flwr run . --federation-config="num-supernodes=50 client-resources-num-cpus=2"
```

---

## pyproject.toml

```toml
[tool.flwr.app.components]
serverapp = "myproject.server_app:app"
clientapp = "myproject.client_app:app"

[tool.flwr.app.config]
num-server-rounds = 3
local-epochs = 1
learning-rate = 0.01
batch-size = 32
fraction-evaluate = 0.5

[tool.flwr.federations]
default = "local-simulation"

[tool.flwr.federations.local-simulation]
options.num-supernodes = 10
```

---

## Project structure (from `flwr new @flwrlabs/quickstart-pytorch`)

```
quickstart-pytorch/
├── pytorchexample/
│   ├── client_app.py   # ClientApp definition
│   ├── server_app.py   # ServerApp definition
│   └── task.py         # model, train(), test(), load_data()
├── pyproject.toml
└── README.md
```

---

## Data loading with Flower Datasets

```python
from flwr_datasets import FederatedDataset
from flwr_datasets.partitioner import IidPartitioner

partitioner = IidPartitioner(num_partitions=num_partitions)
fds = FederatedDataset(dataset="uoft-cs/cifar10", partitioners={"train": partitioner})
partition = fds.load_partition(partition_id)
partition_train_test = partition.train_test_split(test_size=0.2, seed=42)
# apply transforms, wrap in DataLoader as usual
```

---

## ClientApp — Message API (v1.28+, recommended)

```python
# client_app.py
import torch
from flwr.clientapp import ClientApp
from flwr.app import ArrayRecord, RecordDict, MetricRecord, Message, Context

app = ClientApp()

@app.train()
def train(msg: Message, context: Context):
    model = Net()
    # Receive model weights from server
    model.load_state_dict(msg.content["arrays"].to_torch_state_dict())
    device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu")
    model.to(device)

    # Access config from pyproject.toml and per-node config
    partition_id = context.node_config["partition-id"]
    num_partitions = context.node_config["num-partitions"]
    batch_size = context.run_config["batch-size"]
    lr = msg.content["config"]["lr"]           # hyperparams from ServerApp
    epochs = context.run_config["local-epochs"]

    trainloader, _ = load_data(partition_id, num_partitions, batch_size)
    train_loss = train_fn(model, trainloader, epochs, lr, device)

    # Build reply: updated model + metrics
    content = RecordDict({
        "arrays": ArrayRecord(model.state_dict()),
        "metrics": MetricRecord({"train_loss": train_loss,
                                 "num-examples": len(trainloader.dataset)}),
    })
    return Message(content=content, reply_to=msg)

@app.evaluate()
def evaluate(msg: Message, context: Context):
    model = Net()
    model.load_state_dict(msg.content["arrays"].to_torch_state_dict())
    # ... run test(), build reply without model weights
    content = RecordDict({"metrics": MetricRecord({"eval_loss": loss, "eval_acc": acc})})
    return Message(content=content, reply_to=msg)
```

**Key types:**
- `msg.content["arrays"]` → `ArrayRecord` (model weights)
- `msg.content["config"]` → `ConfigRecord` (training hyperparams from server)
- `context.run_config` → values from `[tool.flwr.app.config]` in pyproject.toml
- `context.node_config` → static per-node config (set at deployment time)
- `context.state` → `RecordDict` persisted across rounds (stateful clients)

---

## ServerApp — Message API (v1.28+, recommended)

```python
# server_app.py
import torch
from flwr.serverapp import ServerApp, Grid
from flwr.serverapp.strategy import FedAvg
from flwr.app import ArrayRecord, ConfigRecord, Context

app = ServerApp()

@app.main()
def main(grid: Grid, context: Context) -> None:
    num_rounds = context.run_config["num-server-rounds"]
    lr = context.run_config["learning-rate"]
    fraction_evaluate = context.run_config["fraction-evaluate"]

    # Initialize global model
    global_model = Net()
    arrays = ArrayRecord(global_model.state_dict())

    strategy = FedAvg(fraction_evaluate=fraction_evaluate)

    # Run federated learning
    result = strategy.start(
        grid=grid,
        initial_arrays=arrays,
        train_config=ConfigRecord({"lr": lr}),   # sent to every ClientApp
        num_rounds=num_rounds,
        evaluate_fn=central_evaluate_fn,          # optional server-side eval
    )

    # result.arrays → final aggregated ArrayRecord
    # result.train_metrics / result.eval_metrics → MetricRecords
    torch.save(result.arrays.to_torch_state_dict(), "final_model.pt")
```

**`evaluate_fn` for central (server-side) evaluation:**
```python
def central_evaluate_fn(server_round: int, arrays: ArrayRecord) -> dict:
    model = Net()
    model.load_state_dict(arrays.to_torch_state_dict())
    loss, accuracy = test(model, central_testloader)
    return {"central_loss": loss, "central_accuracy": accuracy}
```

---

## Built-in Strategies

| Strategy | Notes |
|---|---|
| `FedAvg` | Weighted average — default |
| `FedProx` | Proximal term; better on heterogeneous data |
| `FedAdam / FedYogi / FedAdagrad` | Server-side adaptive optimizers |
| `FedMedian / FedTrimmedAvg` | Robust to outliers |
| `Bulyan / Krum / MultiKrum` | Byzantine-resilient |
| `QFedAvg` | Fairer across heterogeneous clients |

```python
from flwr.serverapp.strategy import FedProx
strategy = FedProx(proximal_mu=0.1, fraction_fit=0.5, fraction_evaluate=0.5)
```

---

## Simulation

### Via `flwr run` (recommended)

```bash
# Default: uses local-simulation profile from pyproject.toml
flwr run . --stream

# Set resources permanently for this machine
flwr federation simulation-config \
  --num-supernodes 100 \
  --client-resources-num-cpus 4 \
  --client-resources-num-gpus 0.25

# Override per-run
flwr run . --federation-config="num-supernodes=256 client-resources-num-cpus=1"
```

### Via Python (notebooks / scripts)

```python
from flwr.simulation import run_simulation

run_simulation(
    server_app=ServerApp(server_fn=server_fn),   # or app = ServerApp(); @app.main()
    client_app=ClientApp(client_fn=client_fn),
    num_supernodes=10,
    backend_config={"client_resources": {"num_cpus": 2, "num_gpus": 0.0}},
)
```

### Parallelism formula

`N_parallel = min(SYS_CPUS / num_cpus, SYS_GPUS / num_gpus)`

Resources are **soft limits** — they control concurrency, not strict isolation.
If a ClientApp OOMs on GPU: set `num_gpus=1`, measure VRAM, then compute the fraction.

### Multi-node simulation (Ray cluster)

```bash
# Head node
ray start --head

# Worker nodes (use address printed by head)
ray start --address='192.168.1.132:6379'

# Run from head node — Simulation Runtime distributes automatically
flwr run .

# Teardown
ray stop   # on every node
```

Requirements: same Python env, same code, same dataset partitioning on all nodes.

---

## Differential Privacy

Two approaches — see `references/differential-privacy.md` for full details.

**Central DP (server clips + adds noise):**
```python
from flwr.serverapp.strategy import (
    DifferentialPrivacyServerSideFixedClipping,       # fixed threshold
    DifferentialPrivacyServerSideAdaptiveClipping,    # threshold adjusts per round
    DifferentialPrivacyClientSideFixedClipping,       # client clips, server noises
    DifferentialPrivacyClientSideAdaptiveClipping,
)
from flwr.clientapp.mod import fixedclipping_mod, adaptiveclipping_mod

# Wrap any base strategy
strategy = DifferentialPrivacyServerSideAdaptiveClipping(
    strategy=FedAvg(...), noise_multiplier=0.5, num_sampled_clients=10,
)
```

**Local DP (each client applies DP independently):**
```python
from flwr.clientapp.mod import LocalDpMod
app = ClientApp(client_fn=client_fn, mods=[LocalDpMod(
    clipping_norm=1.0, sensitivity=1.0, epsilon=1.0, delta=1e-5,
)])
```

DP trade-off: lower ε = more private, less accurate. Central DP needs trusted server but has better accuracy than local DP.

---

## Federated Evaluation

Two evaluation modes — see `references/federated-evaluation.md` for full details.

**Centralized (server-side):** pass `evaluate_fn` to `strategy.start()`:
```python
def central_evaluate_fn(server_round: int, arrays: ArrayRecord) -> dict:
    model.load_state_dict(arrays.to_torch_state_dict())
    loss, accuracy = test(model, central_testloader)
    return {"central_loss": loss, "central_accuracy": accuracy}
```

**Federated (client-side):** implement `@app.evaluate()` (shown in ClientApp section above).

Configure from server strategy:
```python
strategy = FedAvg(
    fraction_evaluate=0.2,            # 0.0 disables federated eval
    min_evaluate_clients=2,
    min_available_clients=10,
    on_evaluate_config_fn=lambda rnd: {"val_steps": 5 if rnd < 4 else 10},
)
```

---

## Custom Messages

Send arbitrary data between `ClientApp` and `ServerApp` — see `references/custom-messages.md` for full details.

**Record types in a `RecordDict`:**
- `ArrayRecord` — model weights; auto-aggregated by strategy
- `MetricRecord` — int/float/list metrics; auto-aggregated by strategy
- `ConfigRecord` — int/float/str/bool/bytes; passed through as-is (use for arbitrary serialized objects)

**Sending bytes (arbitrary objects):**
```python
import pickle
config_record = ConfigRecord({"meta": pickle.dumps(my_dataclass)})
# include in RecordDict alongside arrays + metrics
```

**Receiving on ServerApp** — override `aggregate_train` in a custom strategy:
```python
class CustomStrategy(FedAdagrad):
    def aggregate_train(self, server_round, replies):
        for reply in replies:
            if reply.has_content():
                obj = pickle.loads(reply.content["meta_key"]["meta"])
                # use obj ...
        return super().aggregate_train(server_round, replies)
```

---

## Stateful Clients

```python
@app.train()
def train(msg: Message, context: Context):
    # context.state persists across rounds for this node
    if "step" not in context.state.metrics_records:
        context.state.metrics_records["step"] = MetricRecord({"step": 0})
    step = int(context.state.metrics_records["step"]["step"])
    # ... train ...
    context.state.metrics_records["step"] = MetricRecord({"step": step + 1})
```

---

## Architecture

| Component | Role |
|---|---|
| **SuperLink** | Central server — orchestrates runs, routes messages |
| **SuperNode** | Client daemon — executes `ClientApp` per round |
| **SuperExec** | Manages multi-run deployments |
| **SuperGrid** | Flower's managed cloud federation |
| **Mods** | Client-side middleware that intercepts messages |

---

## Reference links

- Full API: https://flower.ai/docs/framework/ref-api/flwr.html
- Simulation guide: https://flower.ai/docs/framework/how-to-run-simulations.html
- Deployment: https://flower.ai/docs/framework/how-to-run-flower-with-deployment-engine.html
- Docker: https://flower.ai/docs/framework/docker/tutorial-quickstart-docker.html
- Advanced PyTorch example (central + federated eval): https://github.com/flwrlabs/flower/tree/main/examples/advanced-pytorch

**Bundled references:**
- `references/numpy-client-api.md` — older NumPyClient API pattern
- `references/custom-strategy.md` — subclassing Strategy, evaluate_fn callback
- `references/custom-messages.md` — RecordDict types, serializing arbitrary objects
- `references/differential-privacy.md` — DP theory, all 4 DP wrappers + LocalDpMod
- `references/federated-evaluation.md` — centralized vs federated eval, config options
