// types/sanitize-html.d.ts — FILE BARU
//
// Deklarasi tipe lokal untuk "sanitize-html", menggantikan @types/sanitize-html.
// Alasan: @types versi terbaru ditulis untuk TypeScript yang lebih baru daripada
// 5.2.2 yang dipin project ini, dan menimbulkan error typecheck.
// Hanya API yang dipakai lib/article-body.ts yang dideklarasikan.
// Berkas ini harus tetap "script" (tanpa import/export di level atas).

declare module "sanitize-html" {
  namespace sanitizeHtml {
    type Attributes = Record<string, string>;

    interface Tag {
      tagName: string;
      attribs: Attributes;
      text?: string;
    }

    type Transformer = (tagName: string, attribs: Attributes) => Tag;

    interface IOptions {
      allowedTags?: string[] | false;
      allowedAttributes?: Record<string, string[]> | false;
      allowedSchemes?: string[] | boolean;
      allowedSchemesByTag?: Record<string, string[]>;
      allowProtocolRelative?: boolean;
      transformTags?: Record<string, string | Transformer>;
    }

    function simpleTransform(
      tagName: string,
      attribs: Attributes,
      merge?: boolean,
    ): Transformer;
  }

  function sanitizeHtml(dirty: string, options?: sanitizeHtml.IOptions): string;

  export = sanitizeHtml;
}
