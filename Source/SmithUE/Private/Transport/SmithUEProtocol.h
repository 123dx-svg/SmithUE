// Copyright 2026, 123dx-svg. MIT License.
#pragma once

#include "Compatibility/SmithUECompat.h"
#include "ToolRegistry/SmithUEToolRegistry.h"
#include "Dom/JsonObject.h"
#include "Dom/JsonValue.h"
#include "Misc/CommandLine.h"
#include "Misc/Parse.h"

namespace SmithUE::Protocol
{
    // Published by the game thread after bind. Workers must not query editor subsystems.
    inline TAtomic<uint16> HttpPort{0};

    inline TSharedPtr<FJsonObject> Describe()
    {
        auto Data = MakeShared<FJsonObject>();
        Data->SetStringField(TEXT("protocol_version"), TEXT("1.0"));
        Data->SetStringField(TEXT("server_name"), TEXT("SmithUE"));
        Data->SetStringField(TEXT("ue_version"), Compat::EngineVersion());

        TArray<FString> Domains;
        for (const auto& Tool : FSmithUEToolRegistry::Get().GetAll())
        {
            Domains.AddUnique(Tool.Category);
        }
        Domains.Sort();
        TArray<TSharedPtr<FJsonValue>> Values;
        for (const FString& Domain : Domains)
        {
            Values.Add(MakeShared<FJsonValueString>(Domain));
        }
        Data->SetArrayField(TEXT("supported_domains"), Values);
        Data->SetNumberField(TEXT("http_port"), HttpPort.Load());

        // Retain the legacy fields for existing clients.
        int32 TcpPort = 0;
        FParse::Value(FCommandLine::Get(), TEXT("SmithUEport="), TcpPort);
        Data->SetNumberField(TEXT("tcp_port"), TcpPort > 0 && TcpPort <= MAX_uint16 ? TcpPort : 13720);
        Data->SetStringField(TEXT("framing_type"), TEXT("length_prefix_le32"));
        auto Response = MakeShared<FJsonObject>();
        Response->SetStringField(TEXT("status"), TEXT("success"));
        Response->SetObjectField(TEXT("data"), Data);
        return Response;
    }
}
