import https from "node:https";

export type OwnerNotification = {
  title: string;
  content: string;
  templateKey?: "new-order" | "low-stock" | "proof";
  variables?: Record<string, string>;
};

type TwilioTemplateOptions = {
  contentSid: string;
  contentVariables: Record<string, string>;
};

function twilioCredentials() {
  const sid = process.env.TWILIO_ACCOUNT_SID?.trim();
  const token = process.env.TWILIO_AUTH_TOKEN?.trim();
  const from = process.env.TWILIO_WHATSAPP_FROM?.trim()?.replace(/^whatsapp:/, "");
  if (!sid || !token || !from) return null;
  return { sid, token, from };
}

function twilioWhatsAppConfig() {
  const credentials = twilioCredentials();
  const to = process.env.OWNER_WHATSAPP_TO?.trim()?.replace(/^whatsapp:/, "");
  if (!credentials || !to) return null;
  return { ...credentials, to };
}

export function getWhatsAppIntegrationStatus() {
  const credentials = Boolean(twilioCredentials());
  return {
    customerNotificationsConfigured: credentials,
    ownerNotificationsConfigured: Boolean(twilioWhatsAppConfig()),
    customerTemplateConfigured: Boolean(process.env.TWILIO_CONTENT_SID_CUSTOMER_STATUS?.trim()),
    orderTemplatesConfigured: Boolean(process.env.TWILIO_CONTENT_SID_NEW_ORDER?.trim() && process.env.TWILIO_CONTENT_SID_LOW_STOCK?.trim()),
  };
}

function twilioTemplateFor(notification: OwnerNotification): TwilioTemplateOptions | null {
  const templateKey = notification.templateKey ?? (notification.title.toLowerCase().includes("nova encomenda") ? "new-order" : notification.title.toLowerCase().includes("stock baixo") ? "low-stock" : notification.title.toLowerCase().includes("comprovativo") ? "proof" : undefined);
  if (!templateKey) return null;

  const sid = (() => {
    switch (templateKey) {
      case "new-order": return process.env.TWILIO_CONTENT_SID_NEW_ORDER?.trim() || undefined;
      case "low-stock": return process.env.TWILIO_CONTENT_SID_LOW_STOCK?.trim() || undefined;
      case "proof": return process.env.TWILIO_CONTENT_SID_PROOF?.trim() || undefined;
    }
  })();

  if (!sid) return null;

  const orderNumber = notification.variables?.order_number ?? notification.title.match(/[A-Z0-9-]{6,}/)?.[0] ?? "AODA-ORDER";
  const customerName = notification.variables?.customer_name ?? notification.content.match(/(?:^|\s)([A-ZÀ-ÖØ-Ý][a-zà-öø-ÿ]+(?:\s+[A-ZÀ-ÖØ-Ý][a-zà-öø-ÿ]+)*)/)?.[0]?.trim() ?? "Cliente";

  const variables = {
    ...(notification.variables ?? {}),
    order_number: orderNumber,
    customer_name: customerName,
    message: notification.content,
    "1": notification.title,
    "2": notification.content,
  };

  return { contentSid: sid, contentVariables: variables };
}

function sendTwilioWhatsAppTo(to: string, message: string, options?: TwilioTemplateOptions) {
  return new Promise<void>((resolve, reject) => {
    const config = twilioCredentials();
    if (!config || !to) {
      resolve();
      return;
    }

    const payload = new URLSearchParams({
      From: `whatsapp:${config.from}`,
      To: `whatsapp:${to}`,
      ...(options?.contentSid ? {
        ContentSid: options.contentSid,
        ContentVariables: JSON.stringify(options.contentVariables),
      } : {
        Body: message,
      }),
    }).toString();

    const request = https.request({
      host: "api.twilio.com",
      path: `/2010-04-01/Accounts/${encodeURIComponent(config.sid)}/Messages.json`,
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "Content-Length": Buffer.byteLength(payload),
        Authorization: `Basic ${Buffer.from(`${config.sid}:${config.token}`).toString("base64")}`,
      },
    }, (response) => {
      let body = "";
      response.on("data", (chunk) => { body += chunk; });
      response.on("end", () => {
        const ok = response.statusCode !== undefined && response.statusCode >= 200 && response.statusCode < 300;
        if (ok) return resolve();
        const parsedBody = body.slice(0, 400);
        console.error("[Notification] Falha ao notificar por Twilio", {
          statusCode: response.statusCode,
          body: parsedBody,
        });
        reject(new Error(`WhatsApp API respondeu ${response.statusCode}: ${parsedBody}`));
      });
    });

    if (typeof request.setTimeout === "function") {
      request.setTimeout(8000, () => {
        request.destroy(new Error("Tempo limite (8s) ao enviar a notificação."));
      });
    }
    request.on("error", reject);
    request.write(payload);
    request.end();
  });
}

function sendTwilioWhatsApp(message: string, options?: TwilioTemplateOptions) {
  const config = twilioWhatsAppConfig();
  if (!config) return Promise.resolve();
  return sendTwilioWhatsAppTo(config.to, message, options);
}

export function renderCustomerMessage(template: string, variables: { customerName: string; orderNumber: string; status: string }) {
  return template
    .replaceAll("{customerName}", variables.customerName)
    .replaceAll("{orderNumber}", variables.orderNumber)
    .replaceAll("{status}", variables.status);
}

export type CustomerNotificationResult = { status: "sent" | "skipped" | "failed"; error?: string };

export async function notifyCustomerWhatsApp(to: string, message: string, variables: Record<string, string> = {}): Promise<CustomerNotificationResult> {
  const recipient = to.replace(/\D/g, "");
  if (!recipient) {
    return { status: "skipped", error: "Cliente sem telefone válido." };
  }
  const config = twilioCredentials();
  if (!config) {
    console.info(`[Customer notification] ${recipient}: ${message}`);
    return { status: "skipped", error: "Twilio não configurado no servidor." };
  }
  const contentSid = process.env.TWILIO_CONTENT_SID_CUSTOMER_STATUS?.trim();
  const template = contentSid ? {
    contentSid,
    contentVariables: {
      ...variables,
      message,
      "1": variables.orderNumber ?? "",
      "2": variables.status ?? "",
      "3": variables.customerName ?? "",
    },
  } : undefined;
  try {
    await sendTwilioWhatsAppTo(recipient, message, template);
    return { status: "sent" };
  } catch (error) {
    const messageText = error instanceof Error ? error.message : String(error);
    console.error("[Customer notification] Falha ao notificar cliente:", messageText);
    return { status: "failed", error: messageText };
  }
}

export async function notifyOwner(notification: OwnerNotification, send: (message: string, options?: TwilioTemplateOptions) => Promise<void> = sendTwilioWhatsApp): Promise<void> {
  const message = `${notification.title}\n${notification.content}`;
  const config = twilioWhatsAppConfig();
  if (!config) {
    console.info(`[Owner notification] ${notification.title}: ${notification.content}`);
    return;
  }

  const template = twilioTemplateFor(notification);
  try {
    await send(message, template ?? undefined);
  } catch (error) {
    console.error("[Owner notification] Falha ao notificar por WhatsApp:", {
      title: notification.title,
      message: error instanceof Error ? error.message : String(error),
    });
  }
}