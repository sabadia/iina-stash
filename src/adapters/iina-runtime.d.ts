// iina-plugin-definition spells these `keyChain*`; IINA 1.5.2 exposes `keychain*`.
declare namespace IINA.API {
  interface Utils {
    keychainRead(service: string, name: string): string | false;
    keychainWrite(service: string, name: string, password: string): boolean;
  }
}
