import React from "react";
import studioIcon from "../../assets/icon.svg";

/** Shared identity; the same vector is used to build the application icons. */
export const StudioMark: React.FC<{ size?: number }> = ({ size = 32 }) => (
  <img src={studioIcon} width={size} height={size} alt="阿良Beta-1" draggable={false} />
);
