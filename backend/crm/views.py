import csv
from decimal import Decimal, InvalidOperation
from django.contrib.auth import authenticate, login, update_session_auth_hash
from django.contrib.auth.hashers import check_password
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from django.db.models import Count, Q, Sum
from django.http import HttpResponse, JsonResponse
from django.middleware.csrf import get_token
from django.middleware.csrf import CsrfViewMiddleware
from django.utils import timezone
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import csrf_protect, ensure_csrf_cookie
from rest_framework import status, viewsets
from rest_framework.decorators import action, api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.authentication import BaseAuthentication
from rest_framework.exceptions import AuthenticationFailed, PermissionDenied
from rest_framework.response import Response
from rest_framework.views import APIView
from .models import Activity, Booking, DataCollectionEntry, Invoice, LoginAttempt, Payment, Service, Technician, TechnicianStatusLog, User
from .permissions import IsAdminRole, IsOwnerOrAdmin, IsTechnicianPortalUser
from .serializers import (ActivitySerializer, BookingSerializer, DataCollectionSerializer, InvoiceSerializer, PaymentSerializer,
                          ServiceSerializer, StatusLogSerializer, TechnicianSerializer, TeamUserCreateSerializer, UserSummarySerializer,
                          TechnicianPortalSerializer, TechnicianSelfRegistrationSerializer, TechnicianBookingSerializer)

def record_activity(actor, event_type, message):
    Activity.objects.create(actor=actor, event_type=event_type, message=message[:240])

@ensure_csrf_cookie
def csrf(request):
    return JsonResponse({"csrfToken": get_token(request)})

@method_decorator(csrf_protect, name="dispatch")
class LoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    def post(self, request):
        username = str(request.data.get("username", "")).strip()
        password = str(request.data.get("password", ""))
        remote = request.META.get("REMOTE_ADDR") or None
        username_key = username.casefold()[:150]
        cutoff = timezone.now() - timezone.timedelta(minutes=15)
        LoginAttempt.objects.filter(attempted_at__lt=timezone.now() - timezone.timedelta(days=1)).delete()
        failures = LoginAttempt.objects.filter(username_key=username_key, remote_address=remote, attempted_at__gte=cutoff).count()
        if failures >= 5:
            return Response({"detail": "Too many sign-in attempts. Try again in 15 minutes."}, status=429)
        user = authenticate(request, username=username, password=password)
        if not user or not user.is_active:
            LoginAttempt.objects.create(username_key=username_key, remote_address=remote)
            return Response({"detail": "The username or password is incorrect."}, status=status.HTTP_400_BAD_REQUEST)
        LoginAttempt.objects.filter(username_key=username_key, remote_address=remote).delete()
        technician_session_id = request.session.get("technician_portal_id")
        login(request, user)
        if technician_session_id:
            request.session["technician_portal_id"] = technician_session_id
        return Response(UserSummarySerializer(user).data)

class LogoutView(APIView):
    def post(self, request):
        for key in ("_auth_user_id", "_auth_user_backend", "_auth_user_hash"):
            request.session.pop(key, None)
        request.session.cycle_key()
        return Response(status=status.HTTP_204_NO_CONTENT)

class MeView(APIView):
    def get(self, request): return Response(UserSummarySerializer(request.user).data)
    def patch(self, request):
        user = request.user
        for field in ("first_name", "last_name", "email", "phone"):
            if field in request.data: setattr(user, field, str(request.data[field]).strip())
        user.save()
        return Response(UserSummarySerializer(user).data)

class ChangePasswordView(APIView):
    def post(self, request):
        if not request.user.check_password(request.data.get("current_password", "")):
            return Response({"current_password": ["Current password is incorrect."]}, status=400)
        try: validate_password(request.data.get("new_password", ""), request.user)
        except DjangoValidationError as exc: return Response({"new_password": exc.messages}, status=400)
        request.user.set_password(request.data["new_password"])
        request.user.save()
        update_session_auth_hash(request, request.user)
        return Response({"detail": "Password updated."})

class DashboardView(APIView):
    def get(self, request):
        month_start = timezone.localdate().replace(day=1)
        bookings = Booking.objects.all()
        metrics = {
            "technicians": Technician.objects.count(),
            "active_technicians": Technician.objects.filter(status="ACTIVE").count(),
            "pending_bookings": bookings.filter(status="PENDING").count(),
            "jobs_this_month": bookings.filter(created_at__date__gte=month_start).count(),
            "assigned_bookings": bookings.filter(status="ASSIGNED").count(),
            "completed_bookings": bookings.filter(status="COMPLETED").count(),
            "plan_collections": (Payment.objects.filter(created_at__date__gte=month_start).aggregate(total=Sum("amount"))["total"] or Decimal("0.00")) if request.user.role == User.Roles.ADMIN else None,
        }
        return Response({"metrics": metrics,
                         "recent_bookings": BookingSerializer(bookings.select_related("technician")[:6], many=True, context={"request": request}).data,
                         "activity": ActivitySerializer((Activity.objects.select_related("actor").filter(actor=request.user) if request.user.role == User.Roles.OPERATOR else Activity.objects.select_related("actor"))[:8], many=True).data})

class TechnicianPortalAuthentication(BaseAuthentication):
    def authenticate(self, request):
        tech_id = request.session.get("technician_portal_id")
        if not tech_id: return None
        try: technician = Technician.objects.get(pk=tech_id)
        except Technician.DoesNotExist:
            request.session.pop("technician_portal_id", None)
            return None
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            check = CsrfViewMiddleware(lambda req: None)
            reason = check.process_view(request._request, lambda req: None, (), {})
            if reason: raise PermissionDenied("CSRF verification failed. Refresh the page and try again.")
        return (technician, None)

@method_decorator(csrf_protect, name="dispatch")
class TechnicianPortalLoginView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    def post(self, request):
        technician_id = str(request.data.get("technician_id", "")).strip().upper()
        password = str(request.data.get("password", ""))
        remote = request.META.get("REMOTE_ADDR") or None
        username_key = ("tech:" + technician_id).casefold()[:150]
        cutoff = timezone.now() - timezone.timedelta(minutes=15)
        if LoginAttempt.objects.filter(username_key=username_key, remote_address=remote, attempted_at__gte=cutoff).count() >= 5:
            return Response({"detail": "Too many sign-in attempts. Try again in 15 minutes."}, status=429)
        technician = Technician.objects.filter(technician_id=technician_id).first()
        if not technician or not technician.password or not check_password(password, technician.password):
            LoginAttempt.objects.create(username_key=username_key, remote_address=remote)
            return Response({"detail": "The technician ID or password is incorrect."}, status=400)
        LoginAttempt.objects.filter(username_key=username_key, remote_address=remote).delete()
        request.session.cycle_key()
        request.session["technician_portal_id"] = technician.pk
        return Response(TechnicianPortalSerializer(technician).data)

@method_decorator(csrf_protect, name="dispatch")
class TechnicianPortalRegisterView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    def post(self, request):
        serializer = TechnicianSelfRegistrationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        technician = serializer.save()
        request.session.cycle_key()
        request.session["technician_portal_id"] = technician.pk
        return Response(TechnicianPortalSerializer(technician).data, status=201)

class TechnicianPortalMeView(APIView):
    authentication_classes = [TechnicianPortalAuthentication]
    permission_classes = [IsTechnicianPortalUser]
    def get(self, request): return Response(TechnicianPortalSerializer(request.user).data)
    def post(self, request):
        request.session.pop("technician_portal_id", None)
        request.session.cycle_key()
        return Response(status=204)

class TechnicianPortalServicesView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    def get(self, request): return Response(ServiceSerializer(Service.objects.filter(is_active=True), many=True).data)

class TechnicianPortalStatusView(APIView):
    authentication_classes = [TechnicianPortalAuthentication]
    permission_classes = [IsTechnicianPortalUser]
    def post(self, request):
        status_value = request.data.get("status")
        if status_value not in (Technician.Status.ACTIVE, Technician.Status.INACTIVE):
            return Response({"status": ["Choose active or inactive."]}, status=400)
        technician = request.user
        if technician.status == Technician.Status.PENDING:
            return Response({"detail": "Your account is awaiting administrator approval."}, status=403)
        technician.status = status_value
        technician.save(update_fields=["status", "updated_at"])
        TechnicianStatusLog.objects.create(technician=technician, status=status_value, note="Updated from technician portal")
        record_activity(None, "technician.availability", f"{technician.name} set availability to {status_value.lower()}")
        return Response(TechnicianPortalSerializer(technician).data)

class TechnicianPortalJobsView(APIView):
    authentication_classes = [TechnicianPortalAuthentication]
    permission_classes = [IsTechnicianPortalUser]
    def get(self, request):
        jobs = Booking.objects.filter(technician=request.user).select_related("service")
        return Response(TechnicianBookingSerializer(jobs, many=True).data)

class TechnicianPortalPendingCallsView(APIView):
    authentication_classes = [TechnicianPortalAuthentication]
    permission_classes = [IsTechnicianPortalUser]
    def get(self, request):
        jobs = Booking.objects.filter(status=Booking.Status.PENDING).filter(city__iexact=request.user.city).select_related("service")
        return Response(TechnicianBookingSerializer(jobs, many=True).data)

class TechnicianPortalAcceptCallView(APIView):
    authentication_classes = [TechnicianPortalAuthentication]
    permission_classes = [IsTechnicianPortalUser]
    def post(self, request, pk):
        if request.user.status != Technician.Status.ACTIVE:
            return Response({"detail": "Set your status to active before accepting a call."}, status=403)
        with transaction.atomic():
            booking = Booking.objects.select_for_update().filter(pk=pk, status=Booking.Status.PENDING, city__iexact=request.user.city).first()
            if not booking: return Response({"detail": "This call is no longer available."}, status=409)
            booking.technician = request.user
            booking.status = Booking.Status.ASSIGNED
            booking.save(update_fields=["technician", "status", "updated_at"])
        record_activity(None, "booking.accepted", f"{booking.booking_id} accepted by {request.user.name}")
        return Response(TechnicianBookingSerializer(booking).data)

class TechnicianViewSet(viewsets.ModelViewSet):
    queryset = Technician.objects.all()
    serializer_class = TechnicianSerializer
    def get_queryset(self):
        qs = super().get_queryset(); params = self.request.query_params
        q = params.get("search", "").strip()
        if q: qs = qs.filter(Q(name__icontains=q) | Q(phone__icontains=q) | Q(technician_id__icontains=q) | Q(city__icontains=q) | Q(services__name__icontains=q))
        for field in ("city", "status"):
            if params.get(field): qs = qs.filter(**{field: params[field]})
        if params.get("service"):
            try: qs = qs.filter(services__id=int(params["service"]))
            except ValueError: qs = qs.filter(services__name__icontains=params["service"])
        if params.get("plan") == "active": qs = qs.exclude(plan=Technician.Plan.NONE)
        return qs
    def get_permissions(self):
        if self.action == "destroy": return [IsAdminRole()]
        if self.action in ("update", "partial_update") and getattr(self.request.user, "role", None) != User.Roles.ADMIN: return [IsAdminRole()]
        return [IsAuthenticated()]
    def perform_create(self, serializer):
        tech = serializer.save(created_by=self.request.user)
        if tech.agreement_accepted and not tech.agreement_accepted_at:
            tech.agreement_accepted_at = timezone.now(); tech.save(update_fields=["agreement_accepted_at"])
        record_activity(self.request.user, "technician.created", f"Technician registered: {tech.name}")
    def perform_update(self, serializer):
        before = self.get_object()
        old_status, previously_accepted = before.status, before.agreement_accepted
        tech = serializer.save()
        if old_status != tech.status: TechnicianStatusLog.objects.create(technician=tech, status=tech.status, submitted_by=self.request.user)
        if tech.agreement_accepted and not previously_accepted and not tech.agreement_accepted_at:
            tech.agreement_accepted_at = timezone.now(); tech.save(update_fields=["agreement_accepted_at"])
        record_activity(self.request.user, "technician.updated", f"Technician updated: {tech.name}")

class ServiceViewSet(viewsets.ModelViewSet):
    queryset = Service.objects.all()
    serializer_class = ServiceSerializer
    def get_queryset(self):
        qs = super().get_queryset().annotate(technicians_count=Count("technicians", distinct=True), bookings_count=Count("bookings", distinct=True))
        if self.request.user.role != User.Roles.ADMIN: qs = qs.filter(is_active=True)
        q = self.request.query_params.get("search", "").strip()
        if q: qs = qs.filter(Q(name__icontains=q) | Q(description__icontains=q))
        return qs
    def get_permissions(self):
        if self.action in ("create", "update", "partial_update", "destroy"): return [IsAdminRole()]
        return [IsAuthenticated()]
    def perform_create(self, serializer):
        service = serializer.save(created_by=self.request.user)
        record_activity(self.request.user, "service.created", f"Service created: {service.name}")
    def perform_update(self, serializer):
        service = serializer.save()
        record_activity(self.request.user, "service.updated", f"Service updated: {service.name}")
    def perform_destroy(self, instance):
        instance.is_active = False
        instance.save(update_fields=["is_active", "updated_at"])
        record_activity(self.request.user, "service.deactivated", f"Service deactivated: {instance.name}")

class DataCollectionViewSet(viewsets.ModelViewSet):
    queryset = DataCollectionEntry.objects.select_related("service", "created_by")
    serializer_class = DataCollectionSerializer
    def get_queryset(self):
        qs = super().get_queryset()
        params = self.request.query_params
        q = params.get("search", "").strip()
        if q:
            qs = qs.filter(Q(name__icontains=q) | Q(city__icontains=q) | Q(contact__icontains=q) | Q(service__name__icontains=q))
        if params.get("city"):
            qs = qs.filter(city__icontains=params["city"])
        if params.get("service"):
            try: qs = qs.filter(service_id=int(params["service"]))
            except ValueError: qs = qs.filter(service__name__icontains=params["service"])
        return qs
    def get_permissions(self):
        if self.action in ("update", "partial_update", "destroy"):
            return [IsAuthenticated(), IsOwnerOrAdmin()]
        return [IsAuthenticated()]
    def perform_create(self, serializer):
        entry = serializer.save(created_by=self.request.user)
        record_activity(self.request.user, "data_collection.created", f"Data collected for {entry.name} in {entry.city}")
    def perform_update(self, serializer):
        entry = serializer.save()
        record_activity(self.request.user, "data_collection.updated", f"Data collection entry updated: {entry.name}")
    def perform_destroy(self, instance):
        record_activity(self.request.user, "data_collection.deleted", f"Data collection entry deleted: {instance.name}")
        instance.delete()

class BookingViewSet(viewsets.ModelViewSet):
    queryset = Booking.objects.select_related("technician", "created_by", "service")
    serializer_class = BookingSerializer
    def get_serializer(self, *args, **kwargs):
        serializer = super().get_serializer(*args, **kwargs)
        if self.request.user.role == User.Roles.OPERATOR:
            serializer.fields["status"].read_only = True
            serializer.fields["technician"].read_only = True
        return serializer
    def get_queryset(self):
        qs = super().get_queryset(); p = self.request.query_params
        q = p.get("search", "").strip()
        if q: qs = qs.filter(Q(booking_id__icontains=q) | Q(customer_name__icontains=q) | Q(phone__icontains=q) | Q(service__name__icontains=q) | Q(city__icontains=q))
        if p.get("status"): qs = qs.filter(status=p["status"])
        if p.get("city"): qs = qs.filter(city__iexact=p["city"])
        if p.get("date_from"): qs = qs.filter(preferred_date__gte=p["date_from"])
        if p.get("date_to"): qs = qs.filter(preferred_date__lte=p["date_to"])
        return qs
    def get_permissions(self):
        if self.action == "destroy": return [IsAdminRole()]
        return [IsAuthenticated()]
    def perform_create(self, serializer):
        booking = serializer.save(created_by=self.request.user)
        record_activity(self.request.user, "booking.created", f"Customer booking created: {booking.booking_id}")
    def perform_update(self, serializer):
        booking = serializer.save()
        record_activity(self.request.user, "booking.updated", f"Booking updated: {booking.booking_id}")
    @action(detail=True, methods=["post"])
    def assign(self, request, pk=None):
        booking = self.get_object(); tech_id = request.data.get("technician_id")
        next_status = request.data.get("status")
        allowed = {choice for choice, _ in Booking.Status.choices}
        if next_status and next_status not in allowed:
            return Response({"status": ["Select a valid booking status."]}, status=400)
        if tech_id:
            try: tech = Technician.objects.get(technician_id=tech_id)
            except Technician.DoesNotExist: return Response({"technician_id": ["Technician not found."]}, status=400)
            if tech.status != Technician.Status.ACTIVE: return Response({"technician_id": ["Only active technicians can be assigned."]}, status=400)
            booking.technician, booking.status = tech, next_status or Booking.Status.ASSIGNED
        else:
            if next_status in (Booking.Status.ASSIGNED, Booking.Status.COMPLETED):
                return Response({"technician_id": ["Select an active technician for this status."]}, status=400)
            booking.technician = None
            booking.status = next_status or Booking.Status.PENDING
        booking.save()
        record_activity(request.user, "booking.assigned", f"{booking.booking_id} assigned to {booking.technician.name if booking.technician else 'nobody'}")
        return Response(BookingSerializer(booking, context={"request": request}).data)

class PaymentViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = Payment.objects.select_related("technician", "created_by")
    serializer_class = PaymentSerializer
    permission_classes = [IsAdminRole]
    def get_queryset(self):
        qs = super().get_queryset(); q = self.request.query_params.get("search", "")
        if q: qs = qs.filter(Q(technician__name__icontains=q) | Q(technician__technician_id__icontains=q) | Q(payment_id__icontains=q))
        return qs

@api_view(["POST"])
@permission_classes([IsAdminRole])
@transaction.atomic
def add_balance(request):
    try:
        tech = Technician.objects.get(pk=request.data.get("technician"))
        amount = Decimal(str(request.data.get("amount", "0")))
        plan = request.data.get("plan", "")
    except (Technician.DoesNotExist, TypeError, ValueError, InvalidOperation):
        return Response({"detail": "Select a valid technician and amount."}, status=400)
    if not amount.is_finite() or amount <= 0 or amount >= Decimal("10000000000") or amount.as_tuple().exponent < -2:
        return Response({"amount": ["Enter an amount greater than zero with no more than two decimal places."]}, status=400)
    if plan not in (Technician.Plan.SILVER, Technician.Plan.GOLD): return Response({"plan": ["Select a valid technician plan."]}, status=400)
    payment = Payment.objects.create(technician=tech, plan=plan, amount=amount, reference=str(request.data.get("reference", ""))[:120], created_by=request.user)
    tech.balance += amount; tech.plan = plan
    tech.last_recharge_at = timezone.now()
    tech.save(update_fields=["balance", "plan", "last_recharge_at", "updated_at"])
    record_activity(request.user, "payment.added", f"{tech.name} balance recharged: ₹{amount}")
    return Response(PaymentSerializer(payment).data, status=201)

class StatusLogViewSet(viewsets.ReadOnlyModelViewSet):
    queryset = TechnicianStatusLog.objects.select_related("technician", "submitted_by")
    serializer_class = StatusLogSerializer
    permission_classes = [IsAdminRole]
    def get_queryset(self):
        qs = super().get_queryset(); p = self.request.query_params; q = p.get("search", "")
        if q: qs = qs.filter(Q(technician__name__icontains=q) | Q(technician__phone__icontains=q) | Q(technician__technician_id__icontains=q))
        if p.get("from_date"): qs = qs.filter(status_date__gte=p["from_date"])
        if p.get("to_date"): qs = qs.filter(status_date__lte=p["to_date"])
        if p.get("today") == "1": qs = qs.filter(status_date=timezone.localdate())
        if p.get("status"): qs = qs.filter(status=p["status"])
        if p.get("city"): qs = qs.filter(technician__city__iexact=p["city"])
        return qs

class InvoiceViewSet(viewsets.ModelViewSet):
    queryset = Invoice.objects.select_related("booking", "created_by", "service")
    serializer_class = InvoiceSerializer
    permission_classes = [IsAdminRole]
    def get_queryset(self):
        qs = super().get_queryset(); p = self.request.query_params; q = p.get("search", "")
        if q: qs = qs.filter(Q(invoice_number__icontains=q) | Q(customer_name__icontains=q) | Q(phone__icontains=q))
        if p.get("status"): qs = qs.filter(status=p["status"])
        return qs
    def perform_create(self, serializer):
        invoice = serializer.save(created_by=self.request.user)
        record_activity(self.request.user, "invoice.created", f"Invoice created: {invoice.invoice_number}")

class TeamUserViewSet(viewsets.ModelViewSet):
    queryset = User.objects.all().order_by("username")
    serializer_class = TeamUserCreateSerializer
    permission_classes = [IsAdminRole]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    def perform_update(self, serializer):
        instance = serializer.instance
        role = serializer.validated_data.get("role", instance.role)
        active = serializer.validated_data.get("is_active", instance.is_active)
        if instance.pk == self.request.user.pk and (role != instance.role or not active):
            from rest_framework.exceptions import ValidationError
            raise ValidationError({"detail": "You cannot change your own role or deactivate your own account."})
        serializer.save()
    def perform_destroy(self, instance):
        if instance.pk == self.request.user.pk:
            from rest_framework.exceptions import ValidationError
            raise ValidationError({"detail": "You cannot remove your own account."})
        instance.is_active = False; instance.save(update_fields=["is_active"])

@api_view(["GET"])
@permission_classes([IsAdminRole])
def agreements(request):
    qs = Technician.objects.filter(agreement_accepted=True).order_by("-agreement_accepted_at")
    q = request.query_params.get("search", "")
    if q: qs = qs.filter(Q(technician_id__icontains=q) | Q(name__icontains=q) | Q(phone__icontains=q) | Q(city__icontains=q))
    return Response([{"id": t.id, "technician_id": t.technician_id, "name": t.name, "phone": t.phone,
                      "city": t.city, "signature": t.agreement_signature, "accepted": t.agreement_accepted,
                      "accepted_at": t.agreement_accepted_at} for t in qs])

@api_view(["GET"])
@permission_classes([IsAdminRole])
def export_csv(request, kind):
    response = HttpResponse(content_type="text/csv; charset=utf-8")
    response["Content-Disposition"] = f'attachment; filename="repairmitra-{kind}.csv"'
    writer = csv.writer(response)
    if kind == "technicians":
        writer.writerow(["Technician ID", "Name", "Phone", "City", "Services", "Status"])
        for t in Technician.objects.prefetch_related("services"): writer.writerow([t.technician_id, t.name, t.phone, t.city, ", ".join(t.services.values_list("name", flat=True)), t.get_status_display()])
    elif kind == "bookings":
        writer.writerow(["Booking ID", "Customer", "Phone", "City", "Area", "Service", "Date", "Time", "Technician", "Status"])
        for b in Booking.objects.select_related("technician", "service"): writer.writerow([b.booking_id, b.customer_name, b.phone, b.city, b.area, b.service.name, b.preferred_date, b.preferred_time, b.technician.name if b.technician else "", b.get_status_display()])
    elif kind == "payments":
        writer.writerow(["Payment ID", "Technician", "Technician ID", "Plan", "Amount", "Date"])
        for p in Payment.objects.select_related("technician"): writer.writerow([p.payment_id, p.technician.name, p.technician.technician_id, p.get_plan_display(), p.amount, p.created_at.date()])
    elif kind == "daily-active":
        writer.writerow(["ID", "Technician ID", "Name", "Phone", "Status", "Status Date", "Submitted"])
        for entry in TechnicianStatusLog.objects.select_related("technician"): writer.writerow([entry.id, entry.technician.technician_id, entry.technician.name, entry.technician.phone, entry.get_status_display(), entry.status_date, entry.created_at])
    else: return Response({"detail": "Export type not found."}, status=404)
    return response
