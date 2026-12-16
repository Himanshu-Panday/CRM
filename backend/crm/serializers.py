from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.hashers import make_password
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework import serializers
from .models import Activity, Booking, DataCollectionEntry, Invoice, Payment, Service, Technician, TechnicianStatusLog, User

class UserSummarySerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ["id", "username", "first_name", "last_name", "email", "phone", "role", "is_active", "date_joined"]

class ServiceSerializer(serializers.ModelSerializer):
    technicians_count = serializers.IntegerField(read_only=True)
    bookings_count = serializers.IntegerField(read_only=True)
    class Meta:
        model = Service
        exclude = ["created_by"]
        read_only_fields = ["created_at", "updated_at"]

class DataCollectionSerializer(serializers.ModelSerializer):
    service_name = serializers.CharField(source="service.name", read_only=True)
    created_by_name = serializers.CharField(source="created_by.username", read_only=True, allow_null=True)
    can_edit = serializers.SerializerMethodField()
    service = serializers.PrimaryKeyRelatedField(queryset=Service.objects.all())
    class Meta:
        model = DataCollectionEntry
        fields = ["id", "name", "city", "service", "service_name", "contact", "created_by_name", "can_edit", "created_at", "updated_at"]
        read_only_fields = ["id", "service_name", "created_by_name", "can_edit", "created_at", "updated_at"]
    def get_can_edit(self, obj):
        request = self.context.get("request")
        return bool(request and (request.user.role == User.Roles.ADMIN or obj.created_by_id == request.user.pk))
    def validate_service(self, value):
        if not value.is_active and (not self.instance or self.instance.service_id != value.pk):
            raise serializers.ValidationError("Choose an active service.")
        return value

class TechnicianSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, required=False, allow_blank=False, min_length=12)
    services = serializers.PrimaryKeyRelatedField(queryset=Service.objects.all(), many=True, required=False)
    service_names = serializers.SerializerMethodField()
    class Meta:
        model = Technician
        exclude = ["created_by"]
        read_only_fields = ["technician_id", "balance", "created_at", "updated_at", "agreement_accepted_at"]
    def get_service_names(self, obj):
        return list(obj.services.values_list("name", flat=True))
    def validate_password(self, value):
        try: validate_password(value)
        except DjangoValidationError as exc: raise serializers.ValidationError(list(exc.messages))
        return value
    def validate(self, attrs):
        request = self.context.get("request")
        password = attrs.get("password")
        if password and attrs.get("name"):
            try: validate_password(password, User(username=attrs["name"][:150]))
            except DjangoValidationError as exc: raise serializers.ValidationError({"password": list(exc.messages)})
        if request and request.user.role == User.Roles.OPERATOR and not self.instance:
            if attrs.get("status", Technician.Status.PENDING) != Technician.Status.PENDING:
                raise serializers.ValidationError({"status": "New operator registrations must be reviewed by an administrator."})
        return attrs
    def create(self, validated_data):
        raw = validated_data.pop("password", None)
        if raw: validated_data["password"] = make_password(raw)
        return super().create(validated_data)
    def update(self, instance, validated_data):
        raw = validated_data.pop("password", None)
        if raw: validated_data["password"] = make_password(raw)
        return super().update(instance, validated_data)

class TechnicianPortalSerializer(serializers.ModelSerializer):
    service_names = serializers.SerializerMethodField()
    class Meta:
        model = Technician
        fields = ["id", "technician_id", "name", "phone", "alternate_number", "city", "area", "service_names", "experience", "team_members", "status", "plan", "balance", "last_recharge_at", "created_at"]
        read_only_fields = fields
    def get_service_names(self, obj):
        return list(obj.services.values_list("name", flat=True))

class TechnicianSelfRegistrationSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=160)
    phone = serializers.CharField(max_length=20)
    alternate_number = serializers.CharField(max_length=20, required=False, allow_blank=True)
    city = serializers.CharField(max_length=100)
    area = serializers.CharField(max_length=180, required=False, allow_blank=True)
    services = serializers.PrimaryKeyRelatedField(queryset=Service.objects.filter(is_active=True), many=True)
    experience = serializers.CharField(max_length=80, required=False, allow_blank=True)
    team_members = serializers.IntegerField(min_value=1, max_value=100, required=False, default=1)
    password = serializers.CharField(write_only=True, min_length=12)
    def validate_services(self, value):
        if not value: raise serializers.ValidationError("Choose at least one service.")
        return value
    def validate_password(self, value):
        try: validate_password(value)
        except DjangoValidationError as exc: raise serializers.ValidationError(list(exc.messages))
        return value
    def validate(self, attrs):
        try: validate_password(attrs["password"], User(username=attrs.get("name", "")[:150]))
        except DjangoValidationError as exc: raise serializers.ValidationError({"password": list(exc.messages)})
        return attrs
    def create(self, validated_data):
        services = validated_data.pop("services")
        raw_password = validated_data.pop("password")
        technician = Technician.objects.create(status=Technician.Status.INACTIVE, password=make_password(raw_password), **validated_data)
        technician.services.set(services)
        return technician

class TechnicianBookingSerializer(serializers.ModelSerializer):
    service_name = serializers.CharField(source="service.name", read_only=True)
    class Meta:
        model = Booking
        fields = ["id", "booking_id", "customer_name", "phone", "city", "area", "service_name", "preferred_date", "preferred_time", "notes", "status", "created_at"]
        read_only_fields = fields

class BookingSerializer(serializers.ModelSerializer):
    technician_id = serializers.CharField(source="technician.technician_id", read_only=True, allow_null=True)
    technician_name = serializers.CharField(source="technician.name", read_only=True, allow_null=True)
    service_name = serializers.CharField(source="service.name", read_only=True)
    service_description = serializers.CharField(source="service.description", read_only=True)
    service = serializers.PrimaryKeyRelatedField(queryset=Service.objects.filter(is_active=True))
    class Meta:
        model = Booking
        exclude = ["created_by"]
        read_only_fields = ["booking_id", "created_at", "updated_at"]
    def validate(self, attrs):
        request = self.context.get("request")
        if request and request.user.role == User.Roles.OPERATOR and not self.instance:
            if attrs.get("status", Booking.Status.PENDING) != Booking.Status.PENDING or attrs.get("technician"):
                raise serializers.ValidationError({"status": "New operator bookings must start as pending and unassigned."})
        return attrs
    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get("request")
        if request and getattr(request.user, "role", None) == User.Roles.OPERATOR:
            data.pop("phone", None)
        return data

class PaymentSerializer(serializers.ModelSerializer):
    technician_id = serializers.CharField(source="technician.technician_id", read_only=True)
    technician_name = serializers.CharField(source="technician.name", read_only=True)
    class Meta:
        model = Payment
        fields = ["id", "payment_id", "technician", "technician_id", "technician_name", "plan", "amount", "reference", "created_at"]
        read_only_fields = fields

class StatusLogSerializer(serializers.ModelSerializer):
    technician_id = serializers.CharField(source="technician.technician_id", read_only=True)
    technician_name = serializers.CharField(source="technician.name", read_only=True)
    phone = serializers.CharField(source="technician.phone", read_only=True)
    class Meta:
        model = TechnicianStatusLog
        fields = ["id", "technician", "technician_id", "technician_name", "phone", "status", "status_date", "note", "created_at"]
        read_only_fields = fields

class InvoiceSerializer(serializers.ModelSerializer):
    booking_number = serializers.CharField(source="booking.booking_id", read_only=True, allow_null=True)
    service_name = serializers.CharField(source="service.name", read_only=True)
    service = serializers.PrimaryKeyRelatedField(queryset=Service.objects.filter(is_active=True))
    class Meta:
        model = Invoice
        exclude = ["created_by"]
        read_only_fields = ["invoice_number", "created_at"]

class ActivitySerializer(serializers.ModelSerializer):
    actor_name = serializers.CharField(source="actor.username", read_only=True, allow_null=True)
    class Meta:
        model = Activity
        fields = ["id", "event_type", "message", "actor_name", "created_at"]
        read_only_fields = fields

class TeamUserCreateSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=12)
    class Meta:
        model = User
        fields = ["id", "username", "first_name", "last_name", "email", "phone", "role", "password", "is_active", "date_joined"]
        read_only_fields = ["id", "date_joined"]
    def validate_password(self, value):
        try: validate_password(value, self.instance)
        except DjangoValidationError as exc: raise serializers.ValidationError(list(exc.messages))
        return value
    def validate(self, attrs):
        password = attrs.get("password")
        if password:
            candidate = User(
                username=attrs.get("username", getattr(self.instance, "username", "")),
                first_name=attrs.get("first_name", getattr(self.instance, "first_name", "")),
                last_name=attrs.get("last_name", getattr(self.instance, "last_name", "")),
                email=attrs.get("email", getattr(self.instance, "email", "")),
            )
            try: validate_password(password, candidate)
            except DjangoValidationError as exc: raise serializers.ValidationError({"password": list(exc.messages)})
        return attrs
    def create(self, validated_data):
        user = User(**{k: v for k, v in validated_data.items() if k != "password"})
        user.set_password(validated_data["password"])
        user.save()
        return user
    def update(self, instance, validated_data):
        password = validated_data.pop("password", None)
        for key, value in validated_data.items(): setattr(instance, key, value)
        if password: instance.set_password(password)
        instance.save()
        return instance
