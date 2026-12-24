from math import dist, hypot
from typing import Annotated, Literal

from allocation import allocate
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field, model_validator


class Contract(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


class Candidate(Contract):
    totalMinor: Annotated[int, Field(ge=0, le=9_007_199_254_740_991)]
    deliveryDays: Annotated[int, Field(ge=1, le=60)]


class RankingRequest(Contract):
    criteriaVersion: Literal["single-supplier-cost-delivery-v1"]
    costWeightBps: Annotated[int, Field(gt=0, lt=10_000)]
    deliveryWeightBps: Annotated[int, Field(gt=0, lt=10_000)]
    candidates: Annotated[list[Candidate], Field(min_length=2, max_length=100)]

    @model_validator(mode="after")
    def validate_weights(self):
        if self.costWeightBps + self.deliveryWeightBps != 10_000:
            raise ValueError("Weights must total 10,000 basis points")
        return self


class RankingResult(Contract):
    algorithmVersion: Literal["single-supplier-topsis-v1"] = "single-supplier-topsis-v1"
    selectedIndex: Annotated[int, Field(ge=0, lt=100)]


app = FastAPI(docs_url=None, redoc_url=None, openapi_url=None)


@app.exception_handler(RequestValidationError)
async def invalid_request(_request: Request, _error: RequestValidationError):
    return JSONResponse(status_code=422, content={"code": "INVALID_RANKING_INPUT"})


app.post("/v1/allocate")(allocate)


@app.post("/v1/topsis", response_model=RankingResult)
def topsis(request: RankingRequest) -> RankingResult:
    cost_norm = hypot(*(option.totalMinor for option in request.candidates))
    delivery_norm = hypot(*(option.deliveryDays for option in request.candidates))
    min_cost = min(option.totalMinor for option in request.candidates)
    min_days = min(option.deliveryDays for option in request.candidates)
    # Translating each axis to its minimum keeps the same distances and preserves small integer differences.
    points = [
        (
            (option.totalMinor - min_cost) / cost_norm * request.costWeightBps if cost_norm else 0.0,
            (option.deliveryDays - min_days) / delivery_norm * request.deliveryWeightBps,
        )
        for option in request.candidates
    ]
    costs, days = zip(*points)
    ideal = (0.0, 0.0)
    anti_ideal = (max(costs), max(days))
    scores = []
    for point in points:
        distance_from_worst = dist(point, anti_ideal)
        distance_total = distance_from_worst + dist(point, ideal)
        scores.append(distance_from_worst / distance_total if distance_total else 0.0)

    # Input order retains the API's cost, delivery and supplier ID tie-break.
    best_score = max(scores)
    selected = next(index for index, score in enumerate(scores) if best_score - score <= 1e-12)
    return RankingResult(selectedIndex=selected)
