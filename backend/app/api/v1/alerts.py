"""Alerts & Incidents router (Phase 7).

RBAC (feature_catalog §3.12 + Phase 6 handoff):
    list rules / incidents / channel status ... all roles
    create / update / delete / toggle rules ... Admin / DevOps
    resolve incidents ........................ Admin / DevOps
"""
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.rbac import RoleChecker
from app.core.security import get_current_user
from app.models.audit import AuditLog
from app.models.user import User
from app.repositories.alert_repo import alert_incident_repo, alert_rule_repo
from app.schemas.alert import (
    AlertIncidentListResponse,
    AlertIncidentResponse,
    AlertRuleCreate,
    AlertRuleListResponse,
    AlertRuleResponse,
    AlertRuleUpdate,
    NotificationChannelsResponse,
)
from app.services import notification_service

router = APIRouter(prefix="/alerts", tags=["Alerts & Incidents"])


def _audit(
    db: Session,
    *,
    user: User,
    action: str,
    resource: str,
    details: str,
    ip_address: str,
) -> None:
    db.add(
        AuditLog(
            user_id=str(user.id),
            username=user.email,
            role=user.role,
            action=action,
            resource=resource,
            details=details,
            ip_address=ip_address,
        )
    )
    db.commit()


def _client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


@router.get("/rules", response_model=AlertRuleListResponse)
def list_rules(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> AlertRuleListResponse:
    rules = alert_rule_repo.list_all(db)
    return AlertRuleListResponse(
        rules=[AlertRuleResponse.model_validate(r) for r in rules],
        total=len(rules),
    )


@router.post("/rules", response_model=AlertRuleResponse, status_code=status.HTTP_201_CREATED)
def create_rule(
    payload: AlertRuleCreate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> AlertRuleResponse:
    if alert_rule_repo.get_by_name(db, payload.name):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"An alert rule named '{payload.name}' already exists.",
        )

    rule = alert_rule_repo.create(
        db,
        {
            "name": payload.name,
            "metric": payload.metric,
            "threshold": payload.threshold,
            "comparison": payload.comparison,
            "duration_minutes": payload.duration_minutes,
            "channels": payload.channels,
            "is_enabled": payload.is_enabled,
        },
    )
    _audit(
        db,
        user=current_user,
        action="CREATE_ALERT_RULE",
        resource=f"Rule: {rule.name}",
        details=f"Created alert rule for {rule.metric} {rule.comparison} {rule.threshold}.",
        ip_address=_client_ip(request),
    )
    return AlertRuleResponse.model_validate(rule)


@router.put("/rules/{rule_id}", response_model=AlertRuleResponse)
def update_rule(
    rule_id: UUID,
    payload: AlertRuleUpdate,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> AlertRuleResponse:
    rule = alert_rule_repo.get(db, rule_id)
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert rule not found.")

    if payload.name and payload.name != rule.name:
        existing = alert_rule_repo.get_by_name(db, payload.name)
        if existing:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"An alert rule named '{payload.name}' already exists.",
            )

    data = payload.model_dump(exclude_unset=True)
    rule = alert_rule_repo.update(db, rule, data)
    _audit(
        db,
        user=current_user,
        action="UPDATE_ALERT_RULE",
        resource=f"Rule: {rule.name}",
        details="Alert rule configuration updated.",
        ip_address=_client_ip(request),
    )
    return AlertRuleResponse.model_validate(rule)


@router.delete("/rules/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rule(
    rule_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> None:
    rule = alert_rule_repo.get(db, rule_id)
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert rule not found.")

    name = rule.name
    alert_rule_repo.delete(db, rule)
    _audit(
        db,
        user=current_user,
        action="DELETE_ALERT_RULE",
        resource=f"Rule: {name}",
        details="Alert rule removed from policy catalog.",
        ip_address=_client_ip(request),
    )


@router.patch("/rules/{rule_id}/toggle", response_model=AlertRuleResponse)
def toggle_rule(
    rule_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> AlertRuleResponse:
    rule = alert_rule_repo.get(db, rule_id)
    if not rule:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert rule not found.")

    rule = alert_rule_repo.update(db, rule, {"is_enabled": not rule.is_enabled})
    _audit(
        db,
        user=current_user,
        action="TOGGLE_ALERT_RULE",
        resource=f"Rule: {rule.name}",
        details=f"Rule status set to {'ENABLED' if rule.is_enabled else 'DISABLED'}.",
        ip_address=_client_ip(request),
    )
    return AlertRuleResponse.model_validate(rule)


@router.get("/incidents", response_model=AlertIncidentListResponse)
def list_incidents(
    resolved: bool | None = Query(None),
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
) -> AlertIncidentListResponse:
    incidents = alert_incident_repo.list_incidents(db, resolved=resolved)
    return AlertIncidentListResponse(
        incidents=[AlertIncidentResponse.model_validate(i) for i in incidents],
        total=len(incidents),
    )


@router.patch("/incidents/{incident_id}/resolve", response_model=AlertIncidentResponse)
def resolve_incident(
    incident_id: UUID,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(RoleChecker(["Admin", "DevOps"])),
) -> AlertIncidentResponse:
    from datetime import datetime, timezone

    incident = alert_incident_repo.get(db, incident_id)
    if not incident:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Incident not found.")

    if incident.is_resolved:
        return AlertIncidentResponse.model_validate(incident)

    incident = alert_incident_repo.update(
        db,
        incident,
        {"is_resolved": True, "resolved_at": datetime.now(timezone.utc)},
    )
    _audit(
        db,
        user=current_user,
        action="RESOLVE_ALERT_INCIDENT",
        resource=f"Incident: {incident.rule_name}",
        details=f"Marked incident on {incident.resource} as resolved.",
        ip_address=_client_ip(request),
    )
    return AlertIncidentResponse.model_validate(incident)


@router.get("/notification-channels", response_model=NotificationChannelsResponse)
def notification_channels(
    _: User = Depends(get_current_user),
) -> NotificationChannelsResponse:
    configured = notification_service.configured_channels()
    return NotificationChannelsResponse(
        slack=configured.get("slack", False),
        teams=configured.get("teams", False),
        email=configured.get("email", False),
    )
