import React from "react";
import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import ContactForm from "@/components/public/ContactForm";

export const metadata: Metadata = {
  title: "Contact Us & Support — HerCompassAI",
  description:
    "Have questions or need assistance? Reach out to the HerCompassAI support team for member assistance, clinical inquiries, or partnership opportunities.",
  openGraph: {
    title: "Contact HerCompassAI",
    description: "Get in touch with our team.",
    url: "https://hercompassai.com/contact",
    siteName: "HerCompassAI",
    type: "website",
  },
};

export default function ContactPage() {
  return (
    <div className="flex min-h-screen flex-col bg-[#FBFBF9] text-[#0F172A]">
      <Navbar />
      <main className="flex-1">
        <section className="border-b border-rose-100/60 bg-gradient-to-b from-rose-50/40 to-[#FBFBF9] py-16 text-center">
          <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
            <h1 className="text-4xl font-extrabold tracking-tight text-slate-900 sm:text-5xl">
              Get in Touch
            </h1>
            <p className="mt-4 text-base text-slate-600 max-w-xl mx-auto">
              We&apos;re here to help. Reach out with questions about your membership, our clinical methodology, or partner support.
            </p>
          </div>
        </section>

        <section className="py-16">
          <div className="mx-auto max-w-3xl px-4 sm:px-6 lg:px-8">
            <div className="rounded-3xl border border-slate-200 bg-white p-8 sm:p-10 shadow-sm">
              <ContactForm />
            </div>
          </div>
        </section>
      </main>
      <Footer />
    </div>
  );
}
