export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
) {
  const safeMessage = error instanceof Error ? error.message : String(error);
  console.error(
    `Firestore ${operationType} error at ${path || "unknown"}:`,
    safeMessage,
  );
  throw new Error(
    `[Firestore ${operationType.toUpperCase()} Error] ${safeMessage}`,
  );
}
