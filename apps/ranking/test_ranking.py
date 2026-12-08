import unittest

from fastapi.testclient import TestClient

from ranking import app


class TopsisTest(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app)

    def rank(self, options, cost_weight=5000, **overrides):
        return self.client.post(
            "/v1/topsis",
            json={
                "criteriaVersion": "single-supplier-cost-delivery-v1",
                "costWeightBps": cost_weight,
                "deliveryWeightBps": 10_000 - cost_weight,
                "candidates": [
                    {"totalMinor": cost, "deliveryDays": days} for cost, days in options
                ],
                **overrides,
            },
        )

    def assert_winner(self, options, expected, cost_weight=5000):
        response = self.rank(options, cost_weight)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json(),
            {"algorithmVersion": "single-supplier-topsis-v1", "selectedIndex": expected},
        )

    def test_cost_and_delivery_tradeoff(self):
        options = [(100, 4), (110, 2), (140, 1)]
        self.assert_winner(options, 2)  # Equal weights, the delivery gap dominates after vector normalization.
        self.assert_winner(options, 0, 9900)

    def test_equal_scores_respect_candidate_order(self):
        self.assert_winner([(100, 2), (200, 1)], 0)
        self.assert_winner([(100, 2), (100, 2)], 0)

    def test_constant_or_zero_criteria_do_not_change_order(self):
        self.assert_winner([(0, 4), (0, 1)], 1)
        self.assert_winner([(2, 1), (1, 1)], 1)
        self.assert_winner([(9_007_199_254_740_991, 1), (9_007_199_254_740_990, 1)], 1)

    def test_rejects_invalid_contract_without_echoing_input(self):
        cases = [
            {"criteriaVersion": "unsupported"},
            {"deliveryWeightBps": 1000},
            {"candidates": [{"totalMinor": 1, "deliveryDays": 1}] * 101},
            {"candidates": [{"totalMinor": 100, "deliveryDays": 1}]},
            {"candidates": [{"totalMinor": 100, "deliveryDays": 1}, {"totalMinor": 200}]},
            {"candidates": [{"totalMinor": 100, "deliveryDays": 1}, {"totalMinor": 200, "deliveryDays": "2"}]},
            {"private": "never echo"},
        ]
        for overrides in cases:
            with self.subTest(overrides=overrides):
                response = self.rank([(100, 4), (110, 2)], **overrides)
                self.assertEqual(response.status_code, 422)
                self.assertEqual(response.json(), {"code": "INVALID_RANKING_INPUT"})


if __name__ == "__main__":
    unittest.main()
