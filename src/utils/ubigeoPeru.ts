import rawUbigeoInei from "ubigeo-peru/src/ubigeo-inei.json";

interface RawUbigeoRow {
  departamento: string;
  provincia: string;
  distrito: string;
  nombre: string;
}

const collator = new Intl.Collator("es", { sensitivity: "base" });

const normalizedRows: RawUbigeoRow[] = (rawUbigeoInei as RawUbigeoRow[]).map((row) => {
  // Corrección de registro oficial en ubigeo-peru donde Bagua figura con provincia "00"
  if (
    row.departamento === "01" &&
    row.provincia === "00" &&
    row.distrito === "00" &&
    row.nombre === "Bagua"
  ) {
    return { ...row, provincia: "02" };
  }
  return row;
});

const departmentNameByCode = new Map<string, string>();
const provinceNameByCode = new Map<string, { depCode: string; name: string }>();

const provincesByDepartment = new Map<string, string[]>();
const districtsByDepAndProv = new Map<string, string[]>();

for (const row of normalizedRows) {
  const name = (row.nombre || "").trim();
  if (!name) continue;

  if (row.provincia === "00" && row.distrito === "00") {
    departmentNameByCode.set(row.departamento, name);
    if (!provincesByDepartment.has(name)) {
      provincesByDepartment.set(name, []);
    }
  }
}

for (const row of normalizedRows) {
  const name = (row.nombre || "").trim();
  if (!name) continue;

  if (row.provincia !== "00" && row.distrito === "00") {
    const depName = departmentNameByCode.get(row.departamento);
    if (!depName) continue;
    provinceNameByCode.set(`${row.departamento}-${row.provincia}`, {
      depCode: row.departamento,
      name
    });
    const provList = provincesByDepartment.get(depName) || [];
    if (!provList.includes(name)) {
      provList.push(name);
      provincesByDepartment.set(depName, provList);
    }
  }
}

for (const row of normalizedRows) {
  const name = (row.nombre || "").trim();
  if (!name) continue;

  if (row.distrito !== "00") {
    const depName = departmentNameByCode.get(row.departamento);
    const provInfo = provinceNameByCode.get(`${row.departamento}-${row.provincia}`);
    if (!depName || !provInfo) continue;

    const key = `${depName}||${provInfo.name}`;
    const distList = districtsByDepAndProv.get(key) || [];
    if (!distList.includes(name)) {
      distList.push(name);
      districtsByDepAndProv.set(key, distList);
    }
  }
}

export const PERU_DEPARTMENTS: string[] = Array.from(provincesByDepartment.keys()).sort((a, b) =>
  collator.compare(a, b)
);

for (const [dep, provs] of provincesByDepartment.entries()) {
  provs.sort((a, b) => collator.compare(a, b));
  provincesByDepartment.set(dep, provs);
}

for (const [key, dists] of districtsByDepAndProv.entries()) {
  dists.sort((a, b) => collator.compare(a, b));
  districtsByDepAndProv.set(key, dists);
}

export function getProvincesByDepartment(department: string): string[] {
  if (!department) return [];
  return provincesByDepartment.get(department) || [];
}

export function getDistrictsByProvince(department: string, province: string): string[] {
  if (!department || !province) return [];
  return districtsByDepAndProv.get(`${department}||${province}`) || [];
}

export function formatExpenseLocation(loc: {
  zone?: string;
  department?: string;
  province?: string;
  district?: string;
}): string {
  const geo = [loc.department, loc.province, loc.district]
    .map((s) => (s || "").trim())
    .filter(Boolean)
    .join(" / ");
  const zone = (loc.zone || "").trim();
  if (zone && geo) return `${zone} • ${geo}`;
  return zone || geo;
}
