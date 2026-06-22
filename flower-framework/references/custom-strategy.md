# Custom Flower Strategy

Subclass `Strategy` from `flwr.server.strategy`:

```python
from typing import Optional, Union
from flwr.common import (
    FitRes, EvaluateRes, Parameters, Scalar,
    ndarrays_to_parameters, parameters_to_ndarrays,
)
from flwr.server.client_proxy import ClientProxy
from flwr.server.strategy import Strategy, FedAvg

class MyStrategy(FedAvg):
    """Extend FedAvg — only override what changes."""

    def aggregate_fit(
        self,
        server_round: int,
        results: list[tuple[ClientProxy, FitRes]],
        failures: list[Union[tuple[ClientProxy, FitRes], BaseException]],
    ) -> tuple[Optional[Parameters], dict[str, Scalar]]:
        # Call parent aggregation
        aggregated_params, metrics = super().aggregate_fit(
            server_round, results, failures
        )
        # Custom logic here (e.g., log, clip, save checkpoint)
        print(f"Round {server_round}: aggregated {len(results)} clients")
        return aggregated_params, metrics

    def evaluate(
        self, server_round: int, parameters: Parameters
    ) -> Optional[tuple[float, dict[str, Scalar]]]:
        """Central (server-side) evaluation — optional."""
        ndarrays = parameters_to_ndarrays(parameters)
        loss, accuracy = central_test(ndarrays)
        return loss, {"accuracy": accuracy}
```

## evaluate_fn callback (alternative to subclassing evaluate)

```python
def get_evaluate_fn(model):
    def evaluate(server_round, parameters, config):
        set_weights(model, parameters)
        loss, accuracy = test(model, central_testloader)
        return loss, {"accuracy": accuracy}
    return evaluate

strategy = FedAvg(
    evaluate_fn=get_evaluate_fn(net),
    on_fit_config_fn=lambda rnd: {"lr": 0.01 * (0.9 ** rnd)},  # decay LR
)
```

## Full Strategy interface (implement from scratch)

```python
class Strategy(ABC):
    def initialize_parameters(self, client_manager) -> Optional[Parameters]: ...
    def configure_fit(self, server_round, parameters, client_manager) -> list: ...
    def aggregate_fit(self, server_round, results, failures) -> tuple: ...
    def configure_evaluate(self, server_round, parameters, client_manager) -> list: ...
    def aggregate_evaluate(self, server_round, results, failures) -> tuple: ...
    def evaluate(self, server_round, parameters) -> Optional[tuple]: ...
```
