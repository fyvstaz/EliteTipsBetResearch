import json
from pathlib import Path


def load_config(config_path: Path, defaults_path: Path, require_runtime: bool = False):
    defaults = json.loads(defaults_path.read_text(encoding="utf-8"))
    if not config_path.exists():
        if require_runtime:
            raise FileNotFoundError(
                f"Config not found: {config_path}. Copy config.example.json to config.json."
            )
        runtime = {}
    else:
        runtime = json.loads(config_path.read_text(encoding="utf-8"))

    config = {**defaults, **runtime}
    runtime_categories = runtime.get("categories", [])
    if not isinstance(runtime_categories, list):
        raise ValueError("Config categories must be a list.")
    config["categories"] = list(dict.fromkeys(
        [*runtime_categories, *defaults["categories"]]
    ))
    for key in ("category_ids", "category_source_names"):
        config[key] = {
            **defaults.get(key, {}),
            **runtime.get(key, {}),
        }
    return config
