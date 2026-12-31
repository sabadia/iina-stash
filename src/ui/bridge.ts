import { decodePayload } from "../core/bridge";

interface IinaWebView {
  postMessage(name: string, data?: unknown): void;
  onMessage(name: string, callback: (data: string) => void): void;
}

declare const iina: IinaWebView;

export const post = (name: string, data: unknown = {}): void => iina.postMessage(name, data);

export const listen = <T>(name: string, callback: (data: T) => void): void =>
  iina.onMessage(name, (raw) => callback(decodePayload<T>(raw)));
