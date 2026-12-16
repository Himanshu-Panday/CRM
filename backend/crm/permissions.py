from rest_framework.permissions import BasePermission
from .models import Technician

class IsAdminRole(BasePermission):
    message = "Administrator access is required."
    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.role == "ADMIN")

class IsOwnerOrAdmin(BasePermission):
    message = "You can only change records you entered."
    def has_object_permission(self, request, view, obj):
        return bool(request.user and request.user.is_authenticated and (request.user.role == "ADMIN" or obj.created_by_id == request.user.pk))

class IsTechnicianPortalUser(BasePermission):
    message = "Sign in with your technician ID to access this portal."
    def has_permission(self, request, view):
        return isinstance(request.user, Technician) and request.session.get("technician_portal_id") == request.user.pk
