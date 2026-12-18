"""Stage order, default probabilities, open stages and the furthest-stage rule."""

STAGES = ["new", "qualified", "proposal", "negotiation", "won", "lost"]
OPEN_STAGES = ["new", "qualified", "proposal", "negotiation"]
CLOSED_STAGES = ["won", "lost"]
FUNNEL_STAGES = ["new", "qualified", "proposal", "negotiation", "won"]

LABELS = {
    "new": "New",
    "qualified": "Qualified",
    "proposal": "Proposal",
    "negotiation": "Negotiation",
    "won": "Won",
    "lost": "Lost",
}

DEFAULT_PROBABILITY = {
    "new": 10,
    "qualified": 25,
    "proposal": 50,
    "negotiation": 75,
    "won": 100,
    "lost": 0,
}


def is_open(stage: str) -> bool:
    """Whether a deal in this stage is still open."""
    return stage in OPEN_STAGES


def default_probability(stage: str) -> int:
    """The stage's usual probability of close, as a whole percentage."""
    return DEFAULT_PROBABILITY[stage]


def initial_furthest_stage(stage: str) -> str:
    """The furthest stage of a deal created in this stage. A deal created as Lost reached New."""
    return "new" if stage == "lost" else stage


def furthest_stage_after(furthest: str, new_stage: str) -> str:
    """The furthest stage after a move: it only goes up, and Lost never changes it."""
    if new_stage == "lost":
        return furthest
    return max(furthest, new_stage, key=FUNNEL_STAGES.index)
