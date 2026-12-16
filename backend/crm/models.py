from django.contrib.auth.models import AbstractUser, UserManager as DjangoUserManager
from django.db import models
from django.utils import timezone

class CRMUserManager(DjangoUserManager):
    def create_superuser(self, username, email=None, password=None, **extra_fields):
        extra_fields.setdefault("role", "ADMIN")
        return super().create_superuser(username, email, password, **extra_fields)

class User(AbstractUser):
    class Roles(models.TextChoices):
        ADMIN = "ADMIN", "Administrator"
        OPERATOR = "OPERATOR", "Operator"
    role = models.CharField(max_length=12, choices=Roles.choices, default=Roles.OPERATOR)
    phone = models.CharField(max_length=20, blank=True)
    objects = CRMUserManager()

class Service(models.Model):
    name = models.CharField(max_length=120, unique=True)
    description = models.TextField()
    is_active = models.BooleanField(default=True, db_index=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="created_services")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    class Meta:
        ordering = ["name"]
    def __str__(self):
        return self.name

class DataCollectionEntry(models.Model):
    name = models.CharField(max_length=160, db_index=True)
    city = models.CharField(max_length=100, db_index=True)
    service = models.ForeignKey(Service, on_delete=models.PROTECT, related_name="collected_entries")
    contact = models.CharField(max_length=40, db_index=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="data_collection_entries")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    class Meta:
        ordering = ["-created_at"]
    def __str__(self):
        return f"{self.name} — {self.city}"

class Technician(models.Model):
    class Status(models.TextChoices):
        ACTIVE = "ACTIVE", "Active"
        PENDING = "PENDING", "Pending"
        INACTIVE = "INACTIVE", "Inactive"
    class Plan(models.TextChoices):
        NONE = "NONE", "No plan"
        SILVER = "SILVER", "Silver"
        GOLD = "GOLD", "Gold"
    technician_id = models.CharField(max_length=24, unique=True, blank=True)
    name = models.CharField(max_length=160)
    phone = models.CharField(max_length=20)
    alternate_number = models.CharField(max_length=20, blank=True)
    city = models.CharField(max_length=100, db_index=True)
    area = models.CharField(max_length=180, blank=True)
    services = models.ManyToManyField(Service, blank=True, related_name="technicians")
    experience = models.CharField(max_length=80, blank=True)
    team_members = models.PositiveSmallIntegerField(default=1)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING, db_index=True)
    plan = models.CharField(max_length=12, choices=Plan.choices, default=Plan.NONE)
    balance = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    last_recharge_at = models.DateTimeField(null=True, blank=True)
    password = models.CharField(max_length=128, blank=True)  # Django encoded hash for technician sign-in.
    agreement_accepted = models.BooleanField(default=False)
    agreement_signature = models.CharField(max_length=160, blank=True)
    agreement_accepted_at = models.DateTimeField(null=True, blank=True)
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="registered_technicians")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    class Meta:
        ordering = ["-created_at"]
    def save(self, *args, **kwargs):
        if not self.technician_id:
            from django.utils.crypto import get_random_string
            self.technician_id = "TECH-" + get_random_string(8, allowed_chars="0123456789").upper()
        super().save(*args, **kwargs)
    def __str__(self):
        return f"{self.technician_id} · {self.name}"

class Booking(models.Model):
    class Status(models.TextChoices):
        PENDING = "PENDING", "Pending"
        ASSIGNED = "ASSIGNED", "Assigned"
        COMPLETED = "COMPLETED", "Completed"
        CANCELLED = "CANCELLED", "Cancelled"
    booking_id = models.CharField(max_length=24, unique=True, blank=True)
    customer_name = models.CharField(max_length=160)
    phone = models.CharField(max_length=20)
    city = models.CharField(max_length=100, db_index=True)
    area = models.CharField(max_length=180)
    service = models.ForeignKey(Service, on_delete=models.PROTECT, related_name="bookings")
    preferred_date = models.DateField()
    preferred_time = models.TimeField()
    notes = models.TextField(blank=True)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.PENDING, db_index=True)
    technician = models.ForeignKey(Technician, null=True, blank=True, on_delete=models.SET_NULL, related_name="bookings")
    created_by = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name="bookings")
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    class Meta:
        ordering = ["-created_at"]
    def save(self, *args, **kwargs):
        if not self.booking_id:
            from django.utils.crypto import get_random_string
            self.booking_id = "BK-" + get_random_string(8, allowed_chars="0123456789")
        super().save(*args, **kwargs)
    def __str__(self):
        return f"{self.booking_id} · {self.customer_name}"

class Payment(models.Model):
    payment_id = models.CharField(max_length=24, unique=True, blank=True)
    technician = models.ForeignKey(Technician, on_delete=models.PROTECT, related_name="payments")
    plan = models.CharField(max_length=12, choices=Technician.Plan.choices)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    reference = models.CharField(max_length=120, blank=True)
    created_by = models.ForeignKey(User, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    class Meta:
        ordering = ["-created_at"]
    def save(self, *args, **kwargs):
        if not self.payment_id:
            from django.utils.crypto import get_random_string
            self.payment_id = "PAY-" + get_random_string(8, allowed_chars="0123456789")
        super().save(*args, **kwargs)

class TechnicianStatusLog(models.Model):
    technician = models.ForeignKey(Technician, on_delete=models.CASCADE, related_name="status_logs")
    status = models.CharField(max_length=12, choices=Technician.Status.choices)
    status_date = models.DateField(default=timezone.localdate, db_index=True)
    note = models.CharField(max_length=240, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    submitted_by = models.ForeignKey(User, null=True, on_delete=models.SET_NULL)
    class Meta:
        ordering = ["-created_at"]

class Invoice(models.Model):
    class Status(models.TextChoices):
        DRAFT = "DRAFT", "Draft"
        SENT = "SENT", "Sent"
        PAID = "PAID", "Paid"
        OVERDUE = "OVERDUE", "Overdue"
        CANCELLED = "CANCELLED", "Cancelled"
    invoice_number = models.CharField(max_length=32, unique=True, blank=True)
    booking = models.ForeignKey(Booking, null=True, blank=True, on_delete=models.SET_NULL, related_name="invoices")
    customer_name = models.CharField(max_length=160)
    phone = models.CharField(max_length=20, blank=True)
    service = models.ForeignKey(Service, on_delete=models.PROTECT, related_name="invoices")
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    status = models.CharField(max_length=12, choices=Status.choices, default=Status.DRAFT)
    issue_date = models.DateField(default=timezone.localdate)
    due_date = models.DateField(null=True, blank=True)
    created_by = models.ForeignKey(User, null=True, on_delete=models.SET_NULL)
    created_at = models.DateTimeField(auto_now_add=True)
    class Meta:
        ordering = ["-created_at"]
    def save(self, *args, **kwargs):
        if not self.invoice_number:
            from django.utils.crypto import get_random_string
            self.invoice_number = "INV-" + get_random_string(8, allowed_chars="0123456789")
        super().save(*args, **kwargs)

class Activity(models.Model):
    actor = models.ForeignKey(User, null=True, on_delete=models.SET_NULL)
    event_type = models.CharField(max_length=50)
    message = models.CharField(max_length=240)
    created_at = models.DateTimeField(auto_now_add=True)
    class Meta:
        ordering = ["-created_at"]

class LoginAttempt(models.Model):
    username_key = models.CharField(max_length=150, db_index=True)
    remote_address = models.GenericIPAddressField(null=True, blank=True, db_index=True)
    attempted_at = models.DateTimeField(auto_now_add=True, db_index=True)
