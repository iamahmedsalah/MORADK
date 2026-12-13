import json
import sys

from ranking import RankingRequest, topsis


def main():
    cases = json.load(sys.stdin)
    results = [topsis(RankingRequest.model_validate(case)).model_dump() for case in cases]
    json.dump(results, sys.stdout)


if __name__ == "__main__":
    main()
