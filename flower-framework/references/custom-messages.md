# Custom Messages Between ClientApp and ServerApp

## Record types (main payload of a Message)

```python
from flwr.app import ArrayRecord, MetricRecord, ConfigRecord, RecordDict

# ConfigRecord — config/hyperparams; supports int, float, str, bool, bytes (and lists)
config = ConfigRecord({"batch_size": 32, "use_augmentation": True, "path": "/data"})

# MetricRecord — only int/float/list[int]/list[float]; auto-aggregated by strategy
metrics = MetricRecord({"accuracy": 0.9, "losses": [0.1, 0.001]})

# ArrayRecord — model weights (PyTorch state_dict or numpy ndarrays)
array_record = ArrayRecord(model.state_dict())             # PyTorch
array_record = ArrayRecord(model.to_numpy_ndarrays())      # other frameworks

# RecordDict — main Message payload; holds named records of any type
rd = RecordDict({"config": config, "metrics": metrics, "arrays": array_record})
```

**Key rule:** `MetricRecord` values are automatically aggregated by the strategy.
`ConfigRecord` values are passed through as-is — useful for arbitrary bytes.

---

## Sending extra metrics from ClientApp

Add any numeric metric to the `MetricRecord` — the strategy will aggregate it:

```python
@app.train()
def train(msg: Message, context: Context):
    import time
    start = time.time()
    # ... train ...
    content = RecordDict({
        "arrays": ArrayRecord(model.state_dict()),
        "metrics": MetricRecord({
            "train_loss": train_loss,
            "num-examples": len(trainloader.dataset),
            "training_time": time.time() - start,   # auto-aggregated
        }),
    })
    return Message(content=content, reply_to=msg)
```

---

## Sending arbitrary Python objects (serialize to bytes)

Use `ConfigRecord` with `pickle` (or safer: `json`) for non-numeric payloads.

**ClientApp — serialize and send:**
```python
import pickle
from flwr.app import ConfigRecord
from mytask import TrainProcessMetadata   # any dataclass/object

@app.train()
def train(msg: Message, context: Context):
    # ... train ...
    metadata = TrainProcessMetadata(
        training_time=elapsed,
        converged=True,
        training_losses={"epoch_1": 0.5, "epoch_2": 0.3},
    )
    content = RecordDict({
        "arrays": ArrayRecord(model.state_dict()),
        "metrics": MetricRecord({"train_loss": loss, "num-examples": n}),
        "train_metadata": ConfigRecord({"meta": pickle.dumps(metadata)}),
    })
    return Message(content=content, reply_to=msg)
```

> **Warning:** `pickle` can execute arbitrary code on unpickling. Prefer `json` or a
> custom serializer for untrusted environments.

**ServerApp strategy — deserialize and use:**

Override `aggregate_train` in a custom strategy:

```python
import pickle
from dataclasses import asdict
from typing import Iterable, Optional
from flwr.serverapp.strategy import FedAdagrad
from flwr.app import ArrayRecord, MetricRecord, Message

class CustomFedAdagrad(FedAdagrad):

    def aggregate_train(
        self,
        server_round: int,
        replies: Iterable[Message],
    ) -> tuple[Optional[ArrayRecord], Optional[MetricRecord]]:

        for reply in replies:
            if reply.has_content():
                metadata = pickle.loads(reply.content["train_metadata"]["meta"])
                print(f"Round {server_round}:", asdict(metadata))

        # Delegate actual aggregation to parent
        return super().aggregate_train(server_round, replies)
```

> Override `aggregate_evaluate` instead if the object was sent from `@app.evaluate()`.

---

## Sending config from ServerApp to ClientApp

Pass a `ConfigRecord` via `train_config` in `strategy.start()`:

```python
strategy.start(
    grid=grid,
    initial_arrays=arrays,
    train_config=ConfigRecord({"lr": 0.01, "momentum": 0.9}),
    num_rounds=num_rounds,
)
```

On the client side: `msg.content["config"]["lr"]`
