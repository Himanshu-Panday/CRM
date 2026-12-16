import django.db.models.deletion
from django.conf import settings
from django.db import migrations, models


DEFAULT_SERVICES = [
    ("AC Repair", "Inspection, maintenance, and repair for air-conditioning systems."),
    ("Refrigerator", "Diagnosis and repair of domestic refrigerators and freezers."),
    ("Washing Machine", "Installation, servicing, and repair of washing machines."),
    ("Microwave", "Diagnosis and repair of microwave ovens."),
    ("Electrical", "Electrical installation, inspection, and repair work."),
    ("Plumbing", "Plumbing installation, maintenance, and repair work."),
    ("Other", "Other customer-requested repair and maintenance services."),
]


def migrate_legacy_services(apps, schema_editor):
    Service = apps.get_model("crm", "Service")
    Technician = apps.get_model("crm", "Technician")
    Booking = apps.get_model("crm", "Booking")
    Invoice = apps.get_model("crm", "Invoice")
    db = schema_editor.connection.alias

    def get_service(name):
        clean_name = str(name or "").strip() or "General Service"
        service = Service.objects.using(db).filter(name__iexact=clean_name).first()
        if service:
            return service
        return Service.objects.using(db).create(name=clean_name, description="Imported from existing CRM records.")

    for name, description in DEFAULT_SERVICES:
        if not Service.objects.using(db).filter(name__iexact=name).exists():
            Service.objects.using(db).create(name=name, description=description)

    for technician in Technician.objects.using(db).all().iterator():
        names = technician.services or []
        if isinstance(names, str):
            names = [part.strip() for part in names.split(",") if part.strip()]
        for name in names:
            technician.service_catalog.add(get_service(name))

    for booking in Booking.objects.using(db).all().iterator():
        booking.service_catalog_id = get_service(booking.service).pk
        booking.save(update_fields=["service_catalog"])

    for invoice in Invoice.objects.using(db).all().iterator():
        invoice.service_catalog_id = get_service(invoice.service).pk
        invoice.save(update_fields=["service_catalog"])


class Migration(migrations.Migration):
    dependencies = [("crm", "0001_initial")]

    operations = [
        migrations.CreateModel(
            name="Service",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("name", models.CharField(max_length=120, unique=True)),
                ("description", models.TextField(blank=True)),
                ("is_active", models.BooleanField(db_index=True, default=True)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("created_by", models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="created_services", to=settings.AUTH_USER_MODEL)),
            ],
            options={"ordering": ["name"]},
        ),
        migrations.AddField(
            model_name="technician", name="service_catalog",
            field=models.ManyToManyField(blank=True, related_name="technicians", to="crm.service"),
        ),
        migrations.AddField(
            model_name="booking", name="service_catalog",
            field=models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, related_name="bookings", to="crm.service"),
        ),
        migrations.AddField(
            model_name="invoice", name="service_catalog",
            field=models.ForeignKey(null=True, on_delete=django.db.models.deletion.PROTECT, related_name="invoices", to="crm.service"),
        ),
        migrations.RunPython(migrate_legacy_services, migrations.RunPython.noop),
        migrations.RemoveField(model_name="technician", name="services"),
        migrations.RemoveField(model_name="booking", name="service"),
        migrations.RemoveField(model_name="invoice", name="service"),
        migrations.RenameField(model_name="technician", old_name="service_catalog", new_name="services"),
        migrations.RenameField(model_name="booking", old_name="service_catalog", new_name="service"),
        migrations.RenameField(model_name="invoice", old_name="service_catalog", new_name="service"),
        migrations.AlterField(
            model_name="booking", name="service",
            field=models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="bookings", to="crm.service"),
        ),
        migrations.AlterField(
            model_name="invoice", name="service",
            field=models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="invoices", to="crm.service"),
        ),
    ]
