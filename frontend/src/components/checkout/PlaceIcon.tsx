import React from "react";
import { Briefcase, Home, MapPin } from "lucide-react";

export const PlaceIcon: React.FC<{ label: string }> = ({ label }) => {
  const Icon = /casa|hogar/i.test(label) ? Home : /trabajo|oficina/i.test(label) ? Briefcase : MapPin;
  return <Icon size={20} aria-hidden="true" />;
};
