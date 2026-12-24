"""Bounded, anonymous, whole-line assignment. NestJS owns all commercial writes."""
from typing import Annotated, Literal
from time import monotonic

from ortools.sat.python import cp_model
from pydantic import BaseModel, ConfigDict, Field, model_validator

Money = Annotated[int, Field(ge=0, le=10**12)]
Index = Annotated[int, Field(ge=0, lt=6)]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Supplier(Strict):
    minimumSubtotalMinor: Money
    shippingMinor: Money
    freeShippingFromMinor: Money | None
    deliveryDays: Annotated[int, Field(ge=1, le=60)]


class Option(Strict):
    line: Index
    supplier: Index
    listed: Money
    total: Money


class AllocationRequest(Strict):
    version: Literal["whole-lines-v1"]
    lines: Annotated[int, Field(ge=1, le=6)]
    suppliers: Annotated[list[Supplier], Field(min_length=1, max_length=6)]
    options: Annotated[list[Option], Field(min_length=1, max_length=36)]

    @model_validator(mode="after")
    def unique_pairs(self):
        pairs = {(o.line, o.supplier) for o in self.options}
        if len(pairs) != len(self.options) or any(
            line >= self.lines or supplier >= len(self.suppliers) for line, supplier in pairs
        ):
            raise ValueError("Invalid assignment domain")
        return self


def allocate(request: AllocationRequest):
    model = cp_model.CpModel()
    choices = [model.new_bool_var(f"x{i}") for i in range(len(request.options))]
    pairs = list(zip(choices, request.options))
    for line in range(request.lines):
        model.add_exactly_one(x for x, o in pairs if o.line == line)
    used = []
    costs = [o.total * x for x, o in pairs]
    last = model.new_int_var(0, 60, "last")
    for index, terms in enumerate(request.suppliers):
        offers = [(x, o) for x, o in pairs if o.supplier == index]
        active = model.new_bool_var(f"used{index}")
        used.append(active)
        count = sum(x for x, _ in offers)
        model.add(count >= active)
        model.add(count <= request.lines * active)
        model.add(last >= terms.deliveryDays * active)
        listed = sum(o.listed * x for x, o in offers)
        model.add(listed >= terms.minimumSubtotalMinor * active)
        threshold = terms.freeShippingFromMinor
        if threshold is None:
            costs.append(terms.shippingMinor * active)
        else:
            free = model.new_bool_var(f"free{index}")
            model.add(free <= active)
            model.add(listed >= threshold).only_enforce_if(free)
            model.add(listed < threshold).only_enforce_if([active, free.Not()])
            costs.append(terms.shippingMinor * (active - free))
    model.add(sum(used) <= 2)
    # One piastre dominates both count and arrival time. A second pass
    # orders tied assignments without multiplying money by a large radix.
    objective = sum(costs) * 200 + sum(used) * 61 + last
    model.minimize(objective)
    solver = cp_model.CpSolver()
    solver.parameters.num_workers = 1
    deadline = monotonic() + 0.35
    for stage in range(2):
        solver.parameters.max_time_in_seconds = max(0.001, deadline - monotonic())
        status = solver.solve(model)
        if status == cp_model.INFEASIBLE and stage == 0:
            return {"status": "infeasible"}
        if status != cp_model.OPTIMAL:
            return {"status": "unavailable"}
        if stage == 0:
            model.add(objective == solver.value(objective))
            model.minimize(sum(x * o.supplier * 7 ** (request.lines - 1 - o.line) for x, o in pairs))
    return {"status": "optimal", "indices": [i for i, x in enumerate(choices) if solver.value(x)]}
