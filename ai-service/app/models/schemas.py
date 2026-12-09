from __future__ import annotations

from pydantic import BaseModel, Field


class CatalogItemIn(BaseModel):
    id: str = Field(max_length=60)
    name: str = Field(max_length=160)
    category: str = Field("", max_length=40)
    cuisine: str = Field("", max_length=60)
    food_type: str | None = Field(None, max_length=10)
    portion: str | None = Field(None, max_length=30)
    is_combo: bool | None = None
    description: str = Field("", max_length=500)
    aliases: list[str] = Field(default_factory=list, max_length=60)  # other names, spellings and native-script names


class CatalogSync(BaseModel):
    items: list[CatalogItemIn] = Field(max_length=20000)


class SearchIn(BaseModel):
    query: str = Field(min_length=1, max_length=120)
    top_k: int = Field(10, ge=1, le=300)
    ids: list[str] | None = Field(None, max_length=20000)  # optional: only score these catalogue ids (e.g. dishes sold nearby)


class PairItem(BaseModel):
    id: str | None = Field(None, max_length=60)
    name: str = Field(max_length=160)
    foodType: str | None = Field(None, max_length=10)
    portionSize: str | None = Field(None, max_length=30)
    isCombo: bool | None = None
    category: str | None = Field(None, max_length=40)
    dishId: str | None = Field(None, max_length=60)
    restaurantId: str | None = Field(None, max_length=60)


class MatchIn(BaseModel):
    reference: PairItem
    candidates: list[PairItem] = Field(max_length=500)


class ParseIn(BaseModel):
    text: str = Field(min_length=1, max_length=500)


class ExplainIn(BaseModel):
    facts: dict
