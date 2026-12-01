"use client";

import React, { useState } from "react";
import { useFormik } from "formik";
import * as Yup from "yup";
import { AlertCircle, CheckCircle2, Loader2, Send } from "lucide-react";

const INQUIRY_TOPICS = [
  "Member Support & Account",
  "Personal Menopause Snapshot™ Inquiries",
  "Partner Experience & Academy",
  "Clinical Research & Evidence Inquiries",
  "Feedback & Suggestions",
] as const;

interface ContactValues {
  name: string;
  email: string;
  topic: string;
  message: string;
}

const contactValidationSchema = Yup.object({
  name: Yup.string()
    .trim()
    .min(2, "First name must be at least 2 characters.")
    .max(100, "First name must be 100 characters or fewer.")
    .required("Please enter your first name."),
  email: Yup.string()
    .trim()
    .email("Please enter a valid email address.")
    .max(254, "Email address is too long.")
    .required("Please enter your email address."),
  topic: Yup.string()
    .trim()
    .oneOf([...INQUIRY_TOPICS], "Please select a valid inquiry topic.")
    .required("Please select an inquiry topic."),
  message: Yup.string()
    .trim()
    .min(10, "Please enter a message of at least 10 characters.")
    .max(4000, "Message must be 4000 characters or fewer.")
    .required("Please enter your message."),
});

interface SubmittedReceipt {
  name: string;
  email: string;
  topic: string;
}

export default function ContactForm() {
  const [receipt, setReceipt] = useState<SubmittedReceipt | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const formik = useFormik<ContactValues>({
    initialValues: {
      name: "",
      email: "",
      topic: INQUIRY_TOPICS[0],
      message: "",
    },
    validationSchema: contactValidationSchema,
    onSubmit: async (values, helpers) => {
      setSubmitError(null);
      const trimmedPayload: ContactValues = {
        name: values.name.trim(),
        email: values.email.trim(),
        topic: values.topic.trim(),
        message: values.message.trim(),
      };

      try {
        const apiBase =
          process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:5000";
        const response = await fetch(`${apiBase}/api/public/contact`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(trimmedPayload),
        });

        let payload: {
          success?: boolean;
          message?: string;
          errors?: Record<string, string[]>;
        } | null = null;
        try {
          payload = await response.json();
        } catch {
          payload = null;
        }

        if (!response.ok || !payload?.success) {
          if (payload?.errors) {
            const fieldErrors: Partial<Record<keyof ContactValues, string>> = {};
            (["name", "email", "topic", "message"] as const).forEach((key) => {
              const first = payload?.errors?.[key]?.[0];
              if (first) fieldErrors[key] = first;
            });
            if (Object.keys(fieldErrors).length > 0) {
              helpers.setErrors(fieldErrors);
            }
          }
          setSubmitError(
            payload?.message ||
              "We could not send your message right now. Please try again or email support@hercompassai.com directly.",
          );
          return;
        }

        setReceipt({
          name: trimmedPayload.name,
          email: trimmedPayload.email,
          topic: trimmedPayload.topic,
        });
      } catch {
        setSubmitError(
          "Network error while sending your message. Please check your connection and try again.",
        );
      } finally {
        helpers.setSubmitting(false);
      }
    },
  });

  const showError = (field: keyof ContactValues): string | undefined => {
    const hasInteracted = Boolean(formik.touched[field]) || formik.submitCount > 0;
    return hasInteracted ? formik.errors[field] : undefined;
  };

  const hasValidationSummary =
    formik.submitCount > 0 && !formik.isValid && Object.keys(formik.errors).length > 0;

  const inputClass = (hasErr: boolean) =>
    `w-full rounded-xl border px-4 py-3 text-sm transition focus:outline-none ${
      hasErr
        ? "border-rose-400 bg-rose-50/40 text-slate-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-200"
        : "border-slate-200 bg-white text-slate-900 focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
    }`;

  if (receipt) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="flex flex-col items-center py-8 text-center space-y-4"
      >
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
          <CheckCircle2 className="h-8 w-8" />
        </div>
        <h2 className="text-2xl font-extrabold text-slate-900">Message Sent</h2>
        <p className="max-w-md text-sm leading-relaxed text-slate-600">
          Thank you, <span className="font-semibold text-slate-800">{receipt.name}</span>. Your{" "}
          <span className="font-semibold text-slate-800">{receipt.topic}</span> message has been
          received. We&apos;ll reply to{" "}
          <span className="font-semibold text-slate-800">{receipt.email}</span> within 24 hours.
        </p>
        <button
          type="button"
          onClick={() => {
            formik.resetForm();
            setReceipt(null);
            setSubmitError(null);
          }}
          className="mt-2 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-5 py-2.5 text-sm font-semibold text-slate-700 shadow-xs hover:bg-slate-50 transition cursor-pointer"
        >
          Send Another Message
        </button>
      </div>
    );
  }

  const nameError = showError("name");
  const emailError = showError("email");
  const topicError = showError("topic");
  const messageError = showError("message");

  return (
    <form onSubmit={formik.handleSubmit} noValidate className="space-y-6">
      {(submitError || hasValidationSummary) && (
        <div
          role="alert"
          aria-live="assertive"
          className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
          <span>
            {submitError || "Please complete the highlighted fields before sending your message."}
          </span>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div>
          <label
            htmlFor="contact-name"
            className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2"
          >
            First Name
          </label>
          <input
            id="contact-name"
            name="name"
            type="text"
            autoComplete="given-name"
            placeholder="Jane"
            value={formik.values.name}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            aria-invalid={Boolean(nameError)}
            aria-describedby={nameError ? "contact-name-error" : undefined}
            className={inputClass(Boolean(nameError))}
          />
          {nameError && (
            <p id="contact-name-error" role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
              {nameError}
            </p>
          )}
        </div>

        <div>
          <label
            htmlFor="contact-email"
            className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2"
          >
            Email Address
          </label>
          <input
            id="contact-email"
            name="email"
            type="email"
            autoComplete="email"
            placeholder="jane@example.com"
            value={formik.values.email}
            onChange={formik.handleChange}
            onBlur={formik.handleBlur}
            aria-invalid={Boolean(emailError)}
            aria-describedby={emailError ? "contact-email-error" : undefined}
            className={inputClass(Boolean(emailError))}
          />
          {emailError && (
            <p id="contact-email-error" role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
              {emailError}
            </p>
          )}
        </div>
      </div>

      <div>
        <label
          htmlFor="contact-topic"
          className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2"
        >
          Inquiry Topic
        </label>
        <select
          id="contact-topic"
          name="topic"
          value={formik.values.topic}
          onChange={formik.handleChange}
          onBlur={formik.handleBlur}
          aria-invalid={Boolean(topicError)}
          aria-describedby={topicError ? "contact-topic-error" : undefined}
          className={inputClass(Boolean(topicError))}
        >
          {INQUIRY_TOPICS.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
        {topicError && (
          <p id="contact-topic-error" role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
            {topicError}
          </p>
        )}
      </div>

      <div>
        <label
          htmlFor="contact-message"
          className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2"
        >
          Message
        </label>
        <textarea
          id="contact-message"
          name="message"
          rows={5}
          placeholder="How can we assist you today?"
          value={formik.values.message}
          onChange={formik.handleChange}
          onBlur={formik.handleBlur}
          aria-invalid={Boolean(messageError)}
          aria-describedby={messageError ? "contact-message-error" : undefined}
          className={inputClass(Boolean(messageError))}
        />
        {messageError && (
          <p id="contact-message-error" role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
            {messageError}
          </p>
        )}
      </div>

      <button
        type="submit"
        disabled={formik.isSubmitting}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-rose-600 py-3.5 text-sm font-semibold text-white shadow-md hover:bg-rose-700 transition cursor-pointer disabled:cursor-not-allowed disabled:opacity-70"
      >
        {formik.isSubmitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span>Sending Message...</span>
          </>
        ) : (
          <>
            <Send className="h-4 w-4" />
            <span>Send Message</span>
          </>
        )}
      </button>

      <div className="pt-4 border-t border-slate-100 text-center text-xs text-slate-500">
        Direct Email:{" "}
        <a
          href="mailto:support@hercompassai.com"
          className="font-semibold text-rose-600 hover:underline"
        >
          support@hercompassai.com
        </a>{" "}
        &bull; Response time within 24 hours.
      </div>
    </form>
  );
}
