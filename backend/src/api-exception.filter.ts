import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import type { Request, Response } from "express";

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost) {
    const context = host.switchToHttp();
    const response = context.getResponse<Response>();
    const request = context.getRequest<Request>();
    const isUniqueConflict =
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      exception.code === "P2002";
    const isInvalidId =
      exception instanceof Prisma.PrismaClientKnownRequestError &&
      exception.code === "P2023";
    const status = exception instanceof HttpException
      ? exception.getStatus()
      : isUniqueConflict
        ? HttpStatus.CONFLICT
        : isInvalidId
          ? HttpStatus.BAD_REQUEST
          : HttpStatus.INTERNAL_SERVER_ERROR;
    const details = exception instanceof HttpException ? exception.getResponse() : undefined;
    const message = typeof details === "string"
      ? details
      : details && typeof details === "object" && "message" in details
        ? Array.isArray(details.message) ? details.message.join(" ") : String(details.message)
        : isUniqueConflict
          ? "A value is already in use by another account. Check the email or mobile number and try again."
          : isInvalidId
            ? "Invalid ID format."
            : "The request could not be completed.";
    if (status >= 500) console.error(`${request.method} ${request.url} failed.`, exception);
    response.status(status).json({ error: message });
  }
}
