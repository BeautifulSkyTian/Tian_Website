import Image from "next/image";
import Markdown, { defaultUrlTransform } from "react-markdown";
import gfm from "remark-gfm";
import math from "remark-math";
import katex from "rehype-katex";
import "katex/dist/katex.min.css";
import "./markdown.css";

export function Document({
  source,
  preview = false,
}: {
  source: string;
  preview?: boolean;
}) {
  return (
    <div className="markdown">
      <Markdown
        skipHtml
        remarkPlugins={[gfm, math]}
        rehypePlugins={[[katex, { trust: false, maxExpand: 500, maxSize: 20 }]]}
        urlTransform={(url, key) => {
          if (key === "src")
            return /^\/media\/[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/.test(url)
              ? url
              : "";
          return /^(https?:\/\/|mailto:|#|\/(?!\/))/i.test(url)
            ? defaultUrlTransform(url)
            : "";
        }}
        components={{
          img: ({ src, alt }) =>
            typeof src === "string" && src ? (
              <Image
                src={(preview ? "/admin" : "") + src}
                alt={alt || ""}
                width={950}
                height={500}
                unoptimized
              />
            ) : (
              <em>Insert an image from the library.</em>
            ),
          a: ({ href, children }) =>
            href ? <a href={href}>{children}</a> : <span>{children}</span>,
        }}
      >
        {source}
      </Markdown>
    </div>
  );
}
