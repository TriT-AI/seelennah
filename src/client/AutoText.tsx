import type { ComponentProps } from "react";

/**
 * Ô chữ cao theo nội dung: người dùng ký vào thư thì phải thấy hết thư, không được cắt mất dòng cuối.
 * Chữ được chép vào một bản sao vô hình nằm cùng ô lưới (CSS `::after`), nên không phải đo bằng JavaScript và không làm trang nhảy.
 */
export function AutoText(props: Omit<ComponentProps<"textarea">, "value"> & { value: string }) {
  return <span className="autotext" data-text={`${props.value} `}><textarea rows={1} {...props} /></span>;
}
