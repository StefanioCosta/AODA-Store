import https from "node:https";
import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifyCustomerWhatsApp, notifyOwner, renderCustomerMessage } from "./_core/notification";

const WHATSAPP_VARS = [
  "TWILIO_ACCOUNT_SID",
  "TWILIO_AUTH_TOKEN",
  "TWILIO_WHATSAPP_FROM",
  "OWNER_WHATSAPP_TO",
  "TWILIO_CONTENT_SID_NEW_ORDER",
  "TWILIO_CONTENT_SID_LOW_STOCK",
  "TWILIO_CONTENT_SID_CUSTOMER_STATUS",
];

beforeEach(() => {
  for (const name of WHATSAPP_VARS) {
    if (name in process.env) delete process.env[name];
  }
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("notifyOwner", () => {
  it("não rebenta sem variáveis configuradas e usa fallback para log", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await expect(notifyOwner({ title: "AODA / nova encomenda", content: "AODA-TESTE · 20000 Kz" })).resolves.toBeUndefined();
    expect(info).toHaveBeenCalled();
  });

  it("não lança erros quando o envio falha e regista erro", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxxxxxxx";
    process.env.TWILIO_AUTH_TOKEN = "token";
    process.env.TWILIO_WHATSAPP_FROM = "+14155555555";
    process.env.OWNER_WHATSAPP_TO = "+244900000000";
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const failingSend = () => Promise.reject(new Error("network down"));
    await expect(notifyOwner({ title: "AODA / nova encomenda", content: "teste" }, failingSend)).resolves.toBeUndefined();
    expect(info).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalled();
  });

  it("envia texto livre quando não há template Twilio configurado", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxxxxxxx";
    process.env.TWILIO_AUTH_TOKEN = "token";
    process.env.TWILIO_WHATSAPP_FROM = "+14155555555";
    process.env.OWNER_WHATSAPP_TO = "+244900000000";

    const requestSpy = vi.spyOn(https, "request").mockImplementation((_options, callback) => {
      const response = new EventEmitter() as any;
      response.statusCode = 200;
      const request = new EventEmitter() as any;
      request.write = vi.fn();
      request.end = vi.fn(() => {
        setImmediate(() => {
          response.emit("data", Buffer.from(JSON.stringify({ sid: "SM123" })));
          response.emit("end");
        });
        callback(response);
      });
      return request;
    });

    await expect(notifyOwner({ title: "AODA / nova encomenda", content: "AODA-TESTE · 20000 Kz" })).resolves.toBeUndefined();
    const request = requestSpy.mock.results[0]?.value as any;
    const payload = request.write.mock.calls[0][0] as string;
    const params = new URLSearchParams(payload);
    expect(params.get("Body")).toContain("AODA / nova encomenda");
    expect(params.has("ContentSid")).toBe(false);
  });

  it("envia template Twilio com ContentSid e ContentVariables quando está configurado", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxxxxxxx";
    process.env.TWILIO_AUTH_TOKEN = "token";
    process.env.TWILIO_WHATSAPP_FROM = "+14155555555";
    process.env.OWNER_WHATSAPP_TO = "+244900000000";
    process.env.TWILIO_CONTENT_SID_NEW_ORDER = "HX123";

    const requestSpy = vi.spyOn(https, "request").mockImplementation((_options, callback) => {
      const response = new EventEmitter() as any;
      response.statusCode = 200;
      const request = new EventEmitter() as any;
      request.write = vi.fn();
      request.end = vi.fn(() => {
        setImmediate(() => {
          response.emit("data", Buffer.from(JSON.stringify({ sid: "SM123" })));
          response.emit("end");
        });
        callback(response);
      });
      return request;
    });

    await expect(notifyOwner({ title: "AODA / nova encomenda", content: "AODA-TESTE · 20000 Kz", templateKey: "new-order" })).resolves.toBeUndefined();
    const request = requestSpy.mock.results[0]?.value as any;
    const payload = request.write.mock.calls[0][0] as string;
    const params = new URLSearchParams(payload);
    expect(params.get("ContentSid")).toBe("HX123");
    expect(params.get("ContentVariables")).toContain("order_number");
    expect(params.has("Body")).toBe(false);
  });

  it("preserva variáveis explícitas do template do proprietário", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxxxxxxx";
    process.env.TWILIO_AUTH_TOKEN = "token";
    process.env.TWILIO_WHATSAPP_FROM = "+14155555555";
    process.env.OWNER_WHATSAPP_TO = "+244900000000";
    process.env.TWILIO_CONTENT_SID_NEW_ORDER = "HX123";

    const requestSpy = vi.spyOn(https, "request").mockImplementation((_options, callback) => {
      const response = new EventEmitter() as any;
      response.statusCode = 200;
      const request = new EventEmitter() as any;
      request.write = vi.fn();
      request.end = vi.fn(() => {
        setImmediate(() => {
          response.emit("data", Buffer.from(JSON.stringify({ sid: "SM123" })));
          response.emit("end");
        });
        callback(response);
      });
      return request;
    });

    await notifyOwner({
      title: "AODA / nova encomenda",
      content: "AODA-999 · Ana · 20000 Kz",
      templateKey: "new-order",
      variables: { "1": "AODA-999", "2": "Ana", "3": "20000" },
    });

    const request = requestSpy.mock.results[0]?.value as any;
    const params = new URLSearchParams(request.write.mock.calls[0][0] as string);
    expect(JSON.parse(params.get("ContentVariables") || "{}")).toMatchObject({ "1": "AODA-999", "2": "Ana", "3": "20000" });
  });

  it("usa o template de stock baixo com as variáveis explícitas", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxxxxxxx";
    process.env.TWILIO_AUTH_TOKEN = "token";
    process.env.TWILIO_WHATSAPP_FROM = "+14155555555";
    process.env.OWNER_WHATSAPP_TO = "+244900000000";
    process.env.TWILIO_CONTENT_SID_LOW_STOCK = "HXLOW";

    const requestSpy = vi.spyOn(https, "request").mockImplementation((_options, callback) => {
      const response = new EventEmitter() as any;
      response.statusCode = 200;
      const request = new EventEmitter() as any;
      request.write = vi.fn();
      request.end = vi.fn(() => {
        setImmediate(() => {
          response.emit("data", Buffer.from(JSON.stringify({ sid: "SM123" })));
          response.emit("end");
        });
        callback(response);
      });
      return request;
    });

    await notifyOwner({
      title: "AODA / alerta de stock baixo",
      content: "Peça X: 2 un.",
      templateKey: "low-stock",
      variables: { "1": "AODA-999", "2": "Peça X: 2 un." },
    });

    const request = requestSpy.mock.results[0]?.value as any;
    const params = new URLSearchParams(request.write.mock.calls[0][0] as string);
    expect(params.get("ContentSid")).toBe("HXLOW");
    expect(JSON.parse(params.get("ContentVariables") || "{}")).toMatchObject({ "1": "AODA-999", "2": "Peça X: 2 un." });
  });
});

describe("renderCustomerMessage", () => {
  it("substitui todas as variáveis do modelo de estado", () => {
    expect(renderCustomerMessage("Olá {customerName}, {orderNumber} está {status}. {customerName}!", {
      customerName: "Ana",
      orderNumber: "AODA-123",
      status: "Confirmada",
    })).toBe("Olá Ana, AODA-123 está Confirmada. Ana!");
  });
});

describe("notifyCustomerWhatsApp", () => {
  it("ignora telefones sem dígitos", async () => {
    await expect(notifyCustomerWhatsApp("—", "Olá")).resolves.toEqual({ status: "skipped", error: "Cliente sem telefone válido." });
  });

  it("usa fallback para log quando o Twilio não está configurado", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    await expect(notifyCustomerWhatsApp("+244 900 000 000", "Olá Ana")).resolves.toEqual({ status: "skipped", error: "Twilio não configurado no servidor." });
    expect(info).toHaveBeenCalledWith("[Customer notification] 244900000000: Olá Ana");
  });

  it("envia texto livre sem template quando não há ContentSid de cliente", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxxxxxxx";
    process.env.TWILIO_AUTH_TOKEN = "token";
    process.env.TWILIO_WHATSAPP_FROM = "+14155555555";
    const requestSpy = vi.spyOn(https, "request").mockImplementation((_options, callback) => {
      const response = new EventEmitter() as any;
      response.statusCode = 200;
      const request = new EventEmitter() as any;
      request.write = vi.fn();
      request.end = vi.fn(() => {
        setImmediate(() => {
          response.emit("data", Buffer.from(JSON.stringify({ sid: "SM123" })));
          response.emit("end");
        });
        callback(response);
      });
      return request;
    });

    await expect(notifyCustomerWhatsApp("+244900000000", "Olá Ana", { orderNumber: "AODA-1", status: "Confirmada", customerName: "Ana" })).resolves.toEqual({ status: "sent" });
    const request = requestSpy.mock.results[0]?.value as any;
    const params = new URLSearchParams(request.write.mock.calls[0][0] as string);
    expect(params.get("To")).toBe("whatsapp:244900000000");
    expect(params.get("Body")).toBe("Olá Ana");
    expect(params.has("ContentSid")).toBe(false);
  });

  it("envia template de cliente com ContentSid e variáveis quando configurado", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxxxxxxx";
    process.env.TWILIO_AUTH_TOKEN = "token";
    process.env.TWILIO_WHATSAPP_FROM = "+14155555555";
    process.env.TWILIO_CONTENT_SID_CUSTOMER_STATUS = "HXCLIENT";
    const requestSpy = vi.spyOn(https, "request").mockImplementation((_options, callback) => {
      const response = new EventEmitter() as any;
      response.statusCode = 200;
      const request = new EventEmitter() as any;
      request.write = vi.fn();
      request.end = vi.fn(() => {
        setImmediate(() => {
          response.emit("data", Buffer.from(JSON.stringify({ sid: "SM123" })));
          response.emit("end");
        });
        callback(response);
      });
      return request;
    });

    await expect(notifyCustomerWhatsApp("+244900000000", "Olá Ana", { orderNumber: "AODA-1", status: "Confirmada", customerName: "Ana" })).resolves.toEqual({ status: "sent" });
    const request = requestSpy.mock.results[0]?.value as any;
    const params = new URLSearchParams(request.write.mock.calls[0][0] as string);
    expect(params.get("ContentSid")).toBe("HXCLIENT");
    expect(JSON.parse(params.get("ContentVariables") || "{}")).toMatchObject({ "1": "AODA-1", "2": "Confirmada", "3": "Ana", message: "Olá Ana" });
    expect(params.has("Body")).toBe(false);
  });

  it("devolve failed quando o envio rebenta", async () => {
    process.env.TWILIO_ACCOUNT_SID = "ACxxxxxxxx";
    process.env.TWILIO_AUTH_TOKEN = "token";
    process.env.TWILIO_WHATSAPP_FROM = "+14155555555";
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(https, "request").mockImplementation(() => {
      const request = new EventEmitter() as any;
      request.write = vi.fn();
      request.end = vi.fn(() => setImmediate(() => request.emit("error", new Error("network down"))));
      return request;
    });
    const result = await notifyCustomerWhatsApp("+244900000000", "Olá Ana");
    expect(result.status).toBe("failed");
    expect(result.error).toContain("network down");
    expect(error).toHaveBeenCalled();
  });
});
