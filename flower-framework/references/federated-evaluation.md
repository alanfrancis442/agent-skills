# Federated Evaluation in Flower

Two approaches, not mutually exclusive:

| | Centralized Evaluation | Federated Evaluation |
|---|---|---|
| Where | Server-side, on a held-out central dataset | Client-side, on each node's local test set |
| When | After aggregation each round | During evaluate rounds |
| Requires | Central dataset with similar distribution | Clients implementing `@app.evaluate()` |
| Configured via | `evaluate_fn` in strategy | `fraction_evaluate`, `on_evaluate_config_fn` |

---

## Centralized (server-side) Evaluation

Pass `evaluate_fn` to the strategy. Called after aggregation every round.

### With Message API (v1.28+)

```python
def central_evaluate_fn(server_round: int, arrays: ArrayRecord) -> dict:
    model = Net()
    model.load_state_dict(arrays.to_torch_state_dict())
    loss, accuracy = test(model, central_testloader)
    return {"central_loss": loss, "central_accuracy": accuracy}

strategy = FedAvg(fraction_evaluate=0.5)
result = strategy.start(
    grid=grid,
    initial_arrays=arrays,
    train_config=ConfigRecord({"lr": lr}),
    num_rounds=num_rounds,
    evaluate_fn=central_evaluate_fn,
)
```

### With NumPyClient API (older)

```python
def get_evaluate_fn(model):
    x_val, y_val = load_central_val_data()

    def evaluate(server_round: int, parameters: NDArrays, config: dict):
        model.set_weights(parameters)
        loss, accuracy = model.evaluate(x_val, y_val)
        return loss, {"accuracy": accuracy}

    return evaluate

strategy = FedAvg(
    evaluate_fn=get_evaluate_fn(model),
    # other args ...
)
```

> **Note:** Centralized evaluation is only possible if a representative central
> validation set exists. Without one, use federated evaluation only.

---

## Federated (client-side) Evaluation

Clients run `@app.evaluate()` on their local held-out test data.

```python
@app.evaluate()
def evaluate(msg: Message, context: Context):
    model = Net()
    model.load_state_dict(msg.content["arrays"].to_torch_state_dict())
    device = torch.device("cuda:0" if torch.cuda.is_available() else "cpu")
    model.to(device)

    partition_id = context.node_config["partition-id"]
    _, testloader = load_data(partition_id, ...)
    loss, accuracy = test_fn(model, testloader, device)

    content = RecordDict({
        "metrics": MetricRecord({
            "eval_loss": loss,
            "eval_acc": accuracy,
            "num-examples": len(testloader.dataset),
        })
    })
    return Message(content=content, reply_to=msg)
```

---

## Configuring federated evaluation from the server

Strategy arguments that control client-side evaluation:

```python
strategy = FedAvg(
    fraction_evaluate=0.2,          # 20% of nodes evaluated each round
                                    # set to 0.0 to disable federated eval
    min_evaluate_clients=2,         # minimum nodes selected regardless of fraction
    min_available_clients=10,       # wait for N nodes before starting eval round
    on_evaluate_config_fn=eval_config_fn,   # send per-round config to clients
)

def eval_config_fn(server_round: int) -> dict:
    """Send different config each round, e.g. more steps later."""
    return {"val_steps": 5 if server_round < 4 else 10}
```

Client accesses config: `msg.content["config"]["val_steps"]`

---

## Evaluating during training (fit-time eval)

With NumPyClient API, `fit()` can return validation metrics alongside updated weights:

```python
def fit(self, parameters, config):
    self.model.set_weights(parameters)
    history = self.model.fit(
        self.x_train, self.y_train, batch_size=32, epochs=2, validation_split=0.1
    )
    results = {
        "loss": history.history["loss"][0],
        "val_loss": history.history["val_loss"][0],
        "val_accuracy": history.history["val_accuracy"][0],
    }
    return self.model.get_weights(), len(self.x_train), results
```

With Message API: add extra keys to the `MetricRecord` in the `@app.train()` reply.

---

## Full example

See: https://github.com/flwrlabs/flower/tree/main/examples/advanced-pytorch
