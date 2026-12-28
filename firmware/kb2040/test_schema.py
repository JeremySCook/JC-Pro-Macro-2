import json
import os
import sys
import unittest

HERE = os.path.dirname(__file__)
sys.path.insert(0, HERE)

from schema import validate_config  # noqa: E402


class SchemaTests(unittest.TestCase):
    def test_default_config(self):
        with open(os.path.join(HERE, "default_config.json")) as handle:
            config = json.load(handle)
        self.assertIsNone(validate_config(config))
        self.assertEqual([layer["id"] for layer in config["layers"]], ["volume", "volume_mod", "fcpx"])
        self.assertEqual(config["layers"][0]["keys"][3], {"type": "df", "layer": "fcpx"})
        self.assertEqual(config["layers"][2]["keys"][3], {"type": "df", "layer": "volume"})

    def test_rejects_bad_version(self):
        with open(os.path.join(HERE, "default_config.json")) as handle:
            config = json.load(handle)
        config["version"] = 99
        self.assertEqual(validate_config(config), "unsupported config version")

    def test_rejects_short_keymap(self):
        with open(os.path.join(HERE, "default_config.json")) as handle:
            config = json.load(handle)
        config["layers"][0]["keys"].pop()
        self.assertEqual(validate_config(config), "layer needs 10 keys")

    def test_rejects_bad_led_anim(self):
        with open(os.path.join(HERE, "default_config.json")) as handle:
            config = json.load(handle)
        config["led_anim"] = "rainbow"
        self.assertEqual(
            validate_config(config),
            "led_anim must be solid, breathe, heatmap, or chase",
        )

    def test_text_action(self):
        with open(os.path.join(HERE, "default_config.json")) as handle:
            config = json.load(handle)
        config["layers"][0]["keys"][0] = {"type": "text", "text": ""}
        self.assertIsNone(validate_config(config))
        config["layers"][0]["keys"][0] = {"type": "text", "text": "HI, there I'm Jeremy"}
        self.assertIsNone(validate_config(config))
        config["layers"][0]["keys"][0] = {"type": "text", "text": 5}
        self.assertEqual(validate_config(config), "text action needs text")
        config["layers"][0]["keys"][0] = {"type": "text", "text": "x" * 129}
        self.assertEqual(validate_config(config), "text longer than 128")

    def test_oled_type(self):
        with open(os.path.join(HERE, "default_config.json")) as handle:
            config = json.load(handle)
        config.pop("oled_type", None)
        self.assertIsNone(validate_config(config))
        config["oled_type"] = "ch1116"
        self.assertIsNone(validate_config(config))
        config["oled_type"] = "ssd1309"
        self.assertEqual(validate_config(config), "oled_type must be ssd1306 or ch1116")

    def test_oled_splash(self):
        with open(os.path.join(HERE, "default_config.json")) as handle:
            config = json.load(handle)
        config.pop("oled_splash", None)
        self.assertIsNone(validate_config(config))
        config["oled_splash"] = False
        self.assertIsNone(validate_config(config))
        config["oled_splash"] = ["CONFIGURE", "", "JCPM2.COM"]
        self.assertIsNone(validate_config(config))
        config["oled_splash"] = "yes"
        self.assertEqual(validate_config(config), "oled_splash must be a list of strings")
        config["oled_splash"] = ["CONFIGURE", 2]
        self.assertEqual(validate_config(config), "oled_splash line must be a string")

    def test_oled_brightness(self):
        with open(os.path.join(HERE, "default_config.json")) as handle:
            config = json.load(handle)
        config.pop("oled_brightness", None)
        self.assertIsNone(validate_config(config))
        config["oled_brightness"] = 0
        self.assertIsNone(validate_config(config))
        config["oled_brightness"] = 256
        self.assertEqual(validate_config(config), "oled_brightness out of range")

    def test_key_sequence(self):
        with open(os.path.join(HERE, "default_config.json")) as handle:
            config = json.load(handle)
        config["layers"][0]["keys"][0] = {
            "type": "key",
            "steps": [
                {"codes": ["LEFT_GUI", "C"]},
                {"delay_ms": 20},
                {"codes": ["LEFT_GUI", "V"]},
            ],
        }
        self.assertIsNone(validate_config(config))
        config["layers"][0]["keys"][0] = {
            "type": "key",
            "steps": [{"codes": ["A"]} for _ in range(17)],
        }
        self.assertEqual(validate_config(config), "key sequence longer than 16")
        config["layers"][0]["keys"][0] = {
            "type": "key",
            "steps": [
                {"codes": ["A"]},
                {"delay_ms": 1001},
                {"codes": ["B"]},
            ],
        }
        self.assertEqual(validate_config(config), "delay_ms out of range")

    def test_mouse_jiggle_action(self):
        with open(os.path.join(HERE, "default_config.json")) as handle:
            config = json.load(handle)
        config["layers"][0]["keys"][0] = {"type": "mouse_jiggle"}
        self.assertIsNone(validate_config(config))
        config["layers"][0]["keys"][0] = {"type": "mouse_jiggle", "speed": 1}
        self.assertIsNone(validate_config(config))

    def test_rejects_unknown_layer(self):
        with open(os.path.join(HERE, "default_config.json")) as handle:
            config = json.load(handle)
        config["layers"][0]["keys"][3] = {"type": "df", "layer": "kicad"}
        self.assertEqual(validate_config(config), "layer id not found")


if __name__ == "__main__":
    unittest.main()
