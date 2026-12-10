import json

from schema import validate_config

CONFIG_PATH = "/config.json"
DEFAULT_PATH = "/default_config.json"


def _read_json(path):
    with open(path, "r") as handle:
        return json.load(handle)


def load_default():
    return _read_json(DEFAULT_PATH)


def load_config():
    try:
        config = _read_json(CONFIG_PATH)
        error = validate_config(config)
        if error:
            print("config.json invalid:", error)
            return load_default()
        return config
    except OSError:
        config = load_default()
        try:
            save_config(config)
        except OSError as exc:
            print("could not write config.json", exc)
        return config
    except ValueError as exc:
        print("config.json not json", exc)
        return load_default()


def save_config(config):
    error = validate_config(config)
    if error:
        return error
    with open(CONFIG_PATH, "w") as handle:
        json.dump(config, handle)
    return None


VISUAL_KEYS = ("brightness", "leds_on", "led_anim")


def save_visuals(config):
    try:
        disk = _read_json(CONFIG_PATH)
        if validate_config(disk):
            disk = config
    except (OSError, ValueError):
        disk = config
    for key in VISUAL_KEYS:
        if key in config:
            disk[key] = config[key]
    return save_config(disk)
