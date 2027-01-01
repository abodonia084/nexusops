from pydantic import BaseModel, ConfigDict
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    """Base for API response schemas.

    Serializes to camelCase (matching the frontend `types.ts` and the API
    spec in docs/api_specification.md) while still accepting snake_case field
    names when constructing from ORM objects.
    """

    model_config = ConfigDict(
        alias_generator=to_camel,
        populate_by_name=True,
        from_attributes=True,
    )
