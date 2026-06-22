# NumPyClient API (pre-v1.28 / compatibility)

Use this pattern when working with older Flower codebases. New projects should use the Message API in SKILL.md.

```python
# client_app.py
from flwr.client import NumPyClient, ClientApp
from flwr.common import Context

class FlowerClient(NumPyClient):
    def fit(self, parameters, config):
        set_weights(net, parameters)          # parameters: list[np.ndarray]
        results = train(net, trainloader, epochs=config.get("local-epochs", 1))
        return get_weights(net), len(trainloader.dataset), results

    def evaluate(self, parameters, config):
        set_weights(net, parameters)
        loss, accuracy = test(net, testloader)
        return loss, len(testloader.dataset), {"accuracy": accuracy}

def client_fn(context: Context):
    partition_id = context.node_config["partition-id"]
    trainloader, testloader = load_data(partition_id)
    return FlowerClient().to_client()

app = ClientApp(client_fn=client_fn)
```

```python
# server_app.py
from flwr.common import Context, ndarrays_to_parameters
from flwr.server import ServerApp, ServerConfig, ServerAppComponents
from flwr.server.strategy import FedAvg

def server_fn(context: Context):
    num_rounds = context.run_config["num-server-rounds"]
    strategy = FedAvg(
        fraction_fit=0.5,
        fraction_evaluate=0.5,
        initial_parameters=ndarrays_to_parameters(get_weights(Net())),
    )
    return ServerAppComponents(
        strategy=strategy,
        config=ServerConfig(num_rounds=num_rounds),
    )

app = ServerApp(server_fn=server_fn)
```

## Helper utilities

```python
import numpy as np
from flwr.common import ndarrays_to_parameters, parameters_to_ndarrays

def get_weights(model) -> list[np.ndarray]:
    return [v.cpu().numpy() for v in model.state_dict().values()]

def set_weights(model, parameters: list[np.ndarray]):
    state_dict = dict(zip(model.state_dict().keys(), 
                          [torch.tensor(p) for p in parameters]))
    model.load_state_dict(state_dict, strict=True)
```
