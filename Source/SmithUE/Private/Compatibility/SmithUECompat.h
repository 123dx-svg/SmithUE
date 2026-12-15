// Copyright 2026, 123dx-svg. MIT License.
#pragma once

#include "CoreMinimal.h"
#include "UObject/UObjectHash.h"
#include "UObject/UObjectGlobals.h"

namespace SmithUE::Compat
{
    inline FString EngineVersion()
    {
        return FString::Printf(TEXT("%d.%d"), ENGINE_MAJOR_VERSION, ENGINE_MINOR_VERSION);
    }

#if SMITHUE_UE58
    inline bool IsSavingPackage() { return UE::IsSavingPackage(); }
    constexpr auto IncludeNested = EGetObjectsFlags::IncludeNestedObjects;
#else
    inline bool IsSavingPackage() { return GIsSavingPackage; }
    constexpr bool IncludeNested = true;
#endif
}
