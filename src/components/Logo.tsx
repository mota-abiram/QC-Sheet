import { useEffect, useState } from "react";
import logoYellow from "@/assets/dmdark1.png"
import logoWhite from "@/assets/dmlight1.png";

export const Logo = () => {
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const checkTheme = () => {
      setIsDark(document.documentElement.classList.contains("dark"));
    };
    
    checkTheme();
    
    const observer = new MutationObserver(checkTheme);
    observer.observe(document.documentElement, { 
      attributes: true, 
      attributeFilter: ["class"] 
    });
    
    return () => observer.disconnect();
  }, []);

  return (
    <div className="flex items-center justify-center w-full mb-[-5px] ">
      <div className="relative w-[220px] h-[100px] overflow-hidden ">
        {/* Light mode logo */}
        <img
          src={logoYellow}
          alt="Digital Mojo"
          className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-300 ease-in-out ${
            isDark ? "opacity-0" : "opacity-100"
          }`}
        />

        {/* Dark mode logo */}
        <img
          src={logoWhite}
          alt="Digital Mojo"
          className={`absolute inset-0 w-full h-full object-contain transition-opacity duration-300 ease-in-out ${
            isDark ? "opacity-100" : "opacity-0"
          }`}
        />
      </div>
    </div>
  );
};
