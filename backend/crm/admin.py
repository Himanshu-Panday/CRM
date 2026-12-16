from django.contrib import admin
from django.contrib.auth.admin import UserAdmin
from .models import Activity, Booking, DataCollectionEntry, Invoice, LoginAttempt, Payment, Service, Technician, TechnicianStatusLog, User

@admin.register(User)
class CrmUserAdmin(UserAdmin):
    fieldsets = UserAdmin.fieldsets + (("CRM access", {"fields": ("role", "phone")}),)
    add_fieldsets = UserAdmin.add_fieldsets + (("CRM access", {"fields": ("role", "phone")}),)

for model in (Service, DataCollectionEntry, Technician, Booking, Payment, TechnicianStatusLog, Invoice, Activity, LoginAttempt):
    admin.site.register(model)
