// Vite answers an import that ends in `?url` with the URL it serves the module at, instead of the module.
declare module "*?url" {
  const url: string;
  export default url;
}
