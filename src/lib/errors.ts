export type DomainErrorCode =
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "ALLERGEN_BLOCKED"
  | "DIET_VIOLATION"
  | "RESTAURANT_CLOSED"
  | "CART_RESTAURANT_CONFLICT"
  | "EMPTY_CART"
  | "BUDGET_EXCEEDED"
  | "HIGH_VALUE_CONFIRMATION_REQUIRED"
  | "CONFIRMATION_INVALID"
  | "CONFIRMATION_EXPIRED"
  | "CONFIRMATION_ALREADY_USED"
  | "CART_MODIFIED_AFTER_PREVIEW"
  | "ORDER_NOT_CANCELLABLE"
  | "INTERNAL_ERROR";

export class DomainError extends Error {
  public readonly code: DomainErrorCode;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;

  constructor(
    code: DomainErrorCode,
    message: string,
    statusCode: number,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = new.target.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }

  toJSON() {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details ? { details: this.details } : {}),
      },
    };
  }
}

export class ValidationError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("VALIDATION_ERROR", message, 400, details);
  }
}

export class UnauthorizedError extends DomainError {
  constructor(message = "Authentication required") {
    super("UNAUTHORIZED", message, 401);
  }
}

export class ForbiddenError extends DomainError {
  constructor(message = "Access denied") {
    super("FORBIDDEN", message, 403);
  }
}

export class NotFoundError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("NOT_FOUND", message, 404, details);
  }
}

export class AllergenBlockedError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("ALLERGEN_BLOCKED", message, 422, details);
  }
}

export class DietViolationError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("DIET_VIOLATION", message, 422, details);
  }
}

export class RestaurantClosedError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("RESTAURANT_CLOSED", message, 422, details);
  }
}

export class CartConflictError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("CART_RESTAURANT_CONFLICT", message, 409, details);
  }
}

export class EmptyCartError extends DomainError {
  constructor(message = "Your cart is empty") {
    super("EMPTY_CART", message, 400);
  }
}

export class BudgetExceededError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("BUDGET_EXCEEDED", message, 422, details);
  }
}

export class HighValueConfirmationRequiredError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("HIGH_VALUE_CONFIRMATION_REQUIRED", message, 409, details);
  }
}

export class ConfirmationError extends DomainError {
  constructor(
    code:
      | "CONFIRMATION_INVALID"
      | "CONFIRMATION_EXPIRED"
      | "CONFIRMATION_ALREADY_USED"
      | "CART_MODIFIED_AFTER_PREVIEW",
    message: string,
    details?: Record<string, unknown>
  ) {
    super(code, message, 409, details);
  }
}

export class OrderCancellationError extends DomainError {
  constructor(message: string, details?: Record<string, unknown>) {
    super("ORDER_NOT_CANCELLABLE", message, 409, details);
  }
}
