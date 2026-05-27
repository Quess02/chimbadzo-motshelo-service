//status enums
exports.ApplicationStatus = {
    SUBMITTED: "SUBMITTED",
    OPEN: "OPEN",
    APPROVED: "APPROVED",
    PROCESSING: "PROCESSING",
    REJECTED: "REJECTED",
    SCHEDULED: "SCHEDULED",
    COMPLETED: "COMPLETED",
    CANCELLED: "CANCELLED",
    OVERDUE: "OVERDUE",
    GRACE_PERIOD: "GRACE_PERIOD"
};
exports.ApplicationState = {
    NEW: "NEW",
    OPEN: "OPEN",
    APPROVED: "APPROVED",
    PROCESSING: "PROCESSING",
    REJECTED: "REJECTED",
    SCHEDULED: "SCHEDULED",
    COMPLETED: "COMPLETED",
    CANCELLED: "CANCELLED"
};
const PaymentStatus = {
    PENDING: "Pending",
    COMPLETED: "Completed",
    FAILED: "Failed",
    REFUNDED: "Refunded"
};
const PaymentMethods = {
    CREDIT_CARD: "Credit Card",
    DEBIT_CARD: "Debit Card",
    BANK_TRANSFER: "Bank Transfer",
    MOBILE_MONEY: "Mobile Money",
    CASH: "Cash"
};