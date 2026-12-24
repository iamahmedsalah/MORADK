import itertools
import random
import unittest
from fastapi.testclient import TestClient

from ranking import app


def reference(data):
    plans = []
    options = data["options"]
    lines = [[i for i, o in enumerate(options) if o["line"] == line] for line in range(data["lines"])]
    for indices in itertools.product(*lines):
        assignment = tuple(options[i]["supplier"] for i in indices)
        suppliers = set(assignment)
        if len(suppliers) > 2:
            continue
        cost = sum(options[i]["total"] for i in indices)
        days = 0
        for s in suppliers:
            terms = data["suppliers"][s]
            listed = sum(options[i]["listed"] for i in indices if options[i]["supplier"] == s)
            if listed < terms["minimumSubtotalMinor"]:
                break
            days = max(days, terms["deliveryDays"])
            threshold = terms["freeShippingFromMinor"]
            if threshold is None or listed < threshold:
                cost += terms["shippingMinor"]
        else:
            plans.append((cost, len(suppliers), days, assignment, sorted(indices)))
    return {"status": "optimal", "indices": min(plans)[-1]} if plans else {"status": "infeasible"}


class AllocationTest(unittest.TestCase):
    def test_against_exhaustive_search(self):
        rng = random.Random(42)
        with TestClient(app) as client:
            for case in range(60):
                n = rng.randint(1, 5)
                suppliers = [dict(minimumSubtotalMinor=rng.choice([0, 200]), shippingMinor=rng.choice([0, 50]),
                                  freeShippingFromMinor=rng.choice([None, 0, 300]), deliveryDays=rng.randint(1, 4))
                             for _ in range(3)]
                options = [dict(line=i, supplier=j, listed=cost, total=cost + rng.choice([0, 10]))
                           for i in range(n) for j in range(3) if rng.random() < .7
                           for cost in [rng.choice([100, 200, 300])]]
                if not options:
                    options.append(dict(line=0, supplier=0, listed=100, total=100))
                request = dict(version="whole-lines-v1", lines=n, suppliers=suppliers, options=options)
                result = client.post("/v1/allocate", json=request)
                self.assertEqual(result.json(), reference(request), case)
            for invalid in [dict(lines=7), dict(options=options * 2), dict(buyer="private")]:
                response = client.post("/v1/allocate", json={**request, **invalid})
                self.assertEqual(response.status_code, 422)
                self.assertNotIn("private", response.text)
