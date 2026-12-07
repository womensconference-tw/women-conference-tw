"use client";

import { useState } from "react";
import {
  ALL_REGIONS,
  REGION_LABELS,
  REGIONS,
  STAFF_ROLE_LABELS,
  STAFF_ROLES,
  type Region,
  type StaffRole,
} from "@/lib/staff";
import { inputClass } from "../../ui";

/**
 * 角色與負責的區。總管理員不分區：選了總管理員時區的選單停用、不送出，
 * 免得看起來像課務組、報報組的「全區」。課務組、報報組選一區或全區。
 * 區一定要明確選：新增帳號、或從總管理員改成其他角色時停在「請選擇」，
 * 免得漏選就開出看得到全部報名的全區帳號。修改課務組、報報組時停在原本的區。
 */
export function ScopeFields({ role: initialRole, region }: { role?: StaffRole; region?: Region | null }) {
  const [role, setRole] = useState<StaffRole>(initialRole ?? "course_team");
  const isAdmin = role === "admin";
  const initialRegion = initialRole && initialRole !== "admin" ? (region ?? ALL_REGIONS) : "";

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="flex flex-col gap-1">
        <span className="font-semibold">角色</span>
        <select
          name="role"
          value={role}
          onChange={(event) => setRole(event.target.value as StaffRole)}
          className={inputClass}
        >
          {STAFF_ROLES.map((candidate) => (
            <option key={candidate} value={candidate}>
              {STAFF_ROLE_LABELS[candidate]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-semibold">負責的區</span>
        {isAdmin ? (
          <select disabled value="" className={inputClass}>
            <option value="">總管理員不分區</option>
          </select>
        ) : (
          <select name="region" defaultValue={initialRegion} required className={inputClass}>
            <option value="" disabled>
              請選擇
            </option>
            <option value={ALL_REGIONS}>全區</option>
            {REGIONS.map((candidate) => (
              <option key={candidate} value={candidate}>
                {REGION_LABELS[candidate]}
              </option>
            ))}
          </select>
        )}
        <span className="text-sm text-muted-foreground">
          {isAdmin ? "總管理員看得到全部、可以修改。" : "課務組、報報組可以選一區或全區，都只能看、不能改。"}
        </span>
      </label>
    </div>
  );
}
