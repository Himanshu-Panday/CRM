from django.urls import include, path
from rest_framework.routers import DefaultRouter
from . import views

router = DefaultRouter()
router.register("technicians", views.TechnicianViewSet)
router.register("services", views.ServiceViewSet)
router.register("data-collection", views.DataCollectionViewSet)
router.register("bookings", views.BookingViewSet)
router.register("payments", views.PaymentViewSet)
router.register("technician-status", views.StatusLogViewSet)
router.register("invoices", views.InvoiceViewSet)
router.register("team-users", views.TeamUserViewSet)

urlpatterns = [
    path("tech-portal/services/", views.TechnicianPortalServicesView.as_view()),
    path("tech-portal/auth/login/", views.TechnicianPortalLoginView.as_view()),
    path("tech-portal/auth/register/", views.TechnicianPortalRegisterView.as_view()),
    path("tech-portal/auth/me/", views.TechnicianPortalMeView.as_view()),
    path("tech-portal/status/", views.TechnicianPortalStatusView.as_view()),
    path("tech-portal/jobs/", views.TechnicianPortalJobsView.as_view()),
    path("tech-portal/pending-calls/", views.TechnicianPortalPendingCallsView.as_view()),
    path("tech-portal/pending-calls/<int:pk>/accept/", views.TechnicianPortalAcceptCallView.as_view()),
    path("auth/csrf/", views.csrf), path("auth/login/", views.LoginView.as_view()),
    path("auth/logout/", views.LogoutView.as_view()), path("auth/me/", views.MeView.as_view()),
    path("auth/change-password/", views.ChangePasswordView.as_view()),
    path("dashboard/", views.DashboardView.as_view()), path("balances/add/", views.add_balance),
    path("agreements/", views.agreements), path("exports/<str:kind>/", views.export_csv),
    path("", include(router.urls)),
]
