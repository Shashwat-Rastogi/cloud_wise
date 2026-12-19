import type {
  ArchitectureBlueprint,
  BlueprintEdge,
  BlueprintNode,
} from "@/lib/intelligence-types";
import type { EstimateResponse } from "@/lib/types";

export function generateArchitectureBlueprint(
  estimate: EstimateResponse
): ArchitectureBlueprint {
  const { workload, recommendation, elasticity } = estimate;
  const { serviceModel, deploymentModel } = recommendation;
  const peakRps = Math.max(...workload.hourlyRps, 0);

  const boundaries: ArchitectureBlueprint["boundaries"] = [];
  const nodes: BlueprintNode[] = [];
  const edges: BlueprintEdge[] = [];

  nodes.push({
    id: "users",
    label: `Users (${workload.users.toLocaleString("en-IN")})`,
    sublabel: `Peak ${peakRps} req/s · ${workload.dataOutGb} GB egress`,
    zone: "external",
    serviceModel: "Client Tier",
    explanation:
      "Students, faculty, or startup users connecting over HTTPS to the web interface and REST endpoints.",
  });

  if (deploymentModel === "Hybrid") {
    boundaries.push(
      { id: "b-ext", label: "External Clients", zone: "external" },
      {
        id: "b-cloud",
        label: "Public Cloud Burst Boundary",
        zone: "public-cloud",
      },
      {
        id: "b-campus",
        label: "ABES Campus Private Boundary (Residency Locked)",
        zone: "campus",
      }
    );

    nodes.push(
      {
        id: "frontend",
        label: "Edge Frontend & Burst Gateway",
        sublabel: `Public ${serviceModel} Routing`,
        zone: "public-cloud",
        serviceModel,
        explanation:
          "Serves static UI and routes overflow bursts above 280 req/s without persisting campus-restricted data.",
      },
      {
        id: "compute",
        label:
          serviceModel === "IaaS"
            ? `Elastic ${workload.iaasSize.toUpperCase()} VM Pool`
            : "Burst Compute Pool",
        sublabel: `Peak ${elasticity.fixedPeakInstances} inst · 1-hr delay`,
        zone: "public-cloud",
        serviceModel,
        explanation:
          "Stateless compute layer handling transient burst spikes on ABES Public Cloud rates.",
      },
      {
        id: "api",
        label: "Campus API Gateway",
        sublabel: "On-Premise Policy Enforcement",
        zone: "campus",
        serviceModel: "Private",
        explanation:
          "Terminates sensitive institutional requests inside campus boundaries.",
      },
      {
        id: "database",
        label: "On-Campus Database & Storage",
        sublabel: `${workload.storageGb} GB Residency Vault`,
        zone: "campus",
        serviceModel: "Private",
        explanation:
          "Holds authoritative records inside campus walls per dataMustStayOnCampus == true.",
      }
    );

    edges.push(
      {
        from: "users",
        to: "frontend",
        label: "HTTPS",
        encryptedHint: "TLS 1.3",
      },
      {
        from: "frontend",
        to: "compute",
        label: "Burst > 280 req/s",
        encryptedHint: "Auto-scale",
      },
      {
        from: "frontend",
        to: "api",
        label: "Campus VPN / Tunnel",
        encryptedHint: "mTLS / Encrypted",
      },
      {
        from: "compute",
        to: "api",
        label: "Stateless Sync",
        encryptedHint: "Private Link",
      },
      {
        from: "api",
        to: "database",
        label: "SQL + Storage R/W",
        encryptedHint: "Campus LAN",
      }
    );
  } else if (deploymentModel === "Private") {
    boundaries.push(
      { id: "b-ext", label: "Campus / Authorized Clients", zone: "external" },
      {
        id: "b-campus",
        label: "ABES Private On-Campus Cloud Boundary",
        zone: "campus",
      }
    );

    nodes.push(
      {
        id: "frontend",
        label: "Campus Portal UI",
        sublabel: "Intranet / TLS Gateway",
        zone: "campus",
        serviceModel,
        explanation: "Internal web layer accessible inside campus perimeter.",
      },
      {
        id: "api",
        label: "Private API Service",
        sublabel: "Restless / Stateless Controller",
        zone: "campus",
        serviceModel,
        explanation:
          "Executes validation and business rules inside private campus compute.",
      },
      {
        id: "compute",
        label:
          serviceModel === "IaaS"
            ? `Private ${workload.iaasSize.toUpperCase()} VM Cluster`
            : "Private Managed Nodes",
        sublabel: `Peak ${elasticity.fixedPeakInstances} node(s) · ≤ 280 req/s`,
        zone: "campus",
        serviceModel,
        explanation:
          "Handles peak demand within campus capacity limits without external cloud spill.",
      },
      {
        id: "database",
        label: "On-Campus DB & Object Store",
        sublabel: `${workload.storageGb} GB Local Store`,
        zone: "campus",
        serviceModel: "Private",
        explanation:
          "Zero public egress of stored student/faculty records (Private Cloud).",
      }
    );

    edges.push(
      { from: "users", to: "frontend", label: "HTTPS", encryptedHint: "TLS" },
      {
        from: "frontend",
        to: "api",
        label: "REST JSON",
        encryptedHint: "Internal TLS",
      },
      {
        from: "api",
        to: "compute",
        label: `${peakRps} req/s peak`,
        encryptedHint: "Private LAN",
      },
      {
        from: "api",
        to: "database",
        label: "Parameterized SQL",
        encryptedHint: "Encrypted",
      }
    );
  } else if (serviceModel === "SaaS") {
    boundaries.push(
      { id: "b-ext", label: "End Users", zone: "external" },
      {
        id: "b-saas",
        label: `${deploymentModel} Cloud · Managed SaaS Boundary`,
        zone: "managed-saas",
      }
    );

    nodes.push(
      {
        id: "frontend",
        label: "SaaS Multi-Tenant Workspace",
        sublabel: `Turnkey Portal · ${workload.users} seats`,
        zone: "managed-saas",
        serviceModel: "SaaS",
        explanation:
          "Vendor-operated application interface requiring zero OS or runtime maintenance.",
      },
      {
        id: "api",
        label: "Vendor Webhook & REST API",
        sublabel: "Zero Infrastructure Ops",
        zone: "managed-saas",
        serviceModel: "SaaS",
        explanation:
          "Provider manages scaling, patching, and uptime automatically.",
      },
      {
        id: "database",
        label: "Vendor Multi-Tenant Storage",
        sublabel: `${workload.storageGb} GB + ₹5/GB egress`,
        zone: "managed-saas",
        serviceModel: "SaaS",
        explanation:
          "Managed storage & data isolation governed by tenant permissions.",
      }
    );

    edges.push(
      { from: "users", to: "frontend", label: "HTTPS", encryptedHint: "TLS 1.3" },
      {
        from: "frontend",
        to: "api",
        label: "Managed Session",
        encryptedHint: "Vendor Mesh",
      },
      {
        from: "api",
        to: "database",
        label: "Tenant Isolated",
        encryptedHint: "Vendor Managed",
      }
    );
  } else {
    // Public or Community PaaS / IaaS
    const boundaryLabel =
      deploymentModel === "Community"
        ? "Community Cloud Boundary (Multi-Campus Shared Pool)"
        : "Public Cloud Boundary (Stateless Elastic Pool)";

    boundaries.push(
      { id: "b-ext", label: "External Users", zone: "external" },
      { id: "b-pub", label: boundaryLabel, zone: "public-cloud" }
    );

    nodes.push(
      {
        id: "frontend",
        label: "Global CDN & Next.js Frontend",
        sublabel: `${deploymentModel} Cloud Edge`,
        zone: "public-cloud",
        serviceModel,
        explanation:
          "Serves UI assets globally while dispatching dynamic workloads to the API tier.",
      },
      {
        id: "api",
        label:
          serviceModel === "PaaS"
            ? "Stateless Serverless / PaaS API"
            : "Load-Balanced REST API",
        sublabel: `${serviceModel} · 70% Target Utilisation`,
        zone: "public-cloud",
        serviceModel,
        explanation:
          serviceModel === "PaaS"
            ? "Scales per request without OS management (Rule S3)."
            : "Managed behind load balancer over OS-controlled VMs (Rule S1).",
      },
      {
        id: "compute",
        label:
          serviceModel === "IaaS"
            ? `IaaS ${workload.iaasSize.toUpperCase()} VM Fleet`
            : "PaaS Elastic Containers",
        sublabel: `Peak ${elasticity.fixedPeakInstances} inst · ${
          workload.proactiveBuffer ? "+1 Standby" : "1-hr delay"
        }`,
        zone: "public-cloud",
        serviceModel,
        explanation:
          workload.needsOsControl
            ? "Full OS & kernel control with explicit scale-up delay behavior."
            : "Managed runtime scaling 150 req/s units cleanly with traffic.",
      },
      {
        id: "database",
        label: "Serverless Postgres & Object Storage",
        sublabel: `${workload.storageGb} GB · HTTPS SQL`,
        zone: "public-cloud",
        serviceModel: "PaaS",
        explanation:
          "Connectionless HTTP Postgres persistence + cloud object/blob storage.",
      }
    );

    edges.push(
      { from: "users", to: "frontend", label: "HTTPS", encryptedHint: "TLS 1.3" },
      {
        from: "frontend",
        to: "api",
        label: `REST (${peakRps} req/s peak)`,
        encryptedHint: "HTTPS",
      },
      {
        from: "api",
        to: "compute",
        label: "Auto-Scaled Pool",
        encryptedHint: "Internal",
      },
      {
        from: "api",
        to: "database",
        label: "HTTP SQL + Storage",
        encryptedHint: "TLS Required",
      }
    );
  }

  return {
    title: `${serviceModel} on ${deploymentModel} Cloud — Dynamic Blueprint`,
    serviceModel,
    deploymentModel,
    boundaries,
    nodes,
    edges,
  };
}
