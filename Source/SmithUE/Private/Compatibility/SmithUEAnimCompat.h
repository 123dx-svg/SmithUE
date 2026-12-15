// Copyright 2026, 123dx-svg. MIT License.
#pragma once

#include "AnimGraphNode_Base.h"
#include "UObject/UnrealType.h"

namespace SmithUE::Compat
{
	// UE5.2 stores the map directly. UE5.8 moves it onto an instanced Binding
	// whose concrete class is engine-private. Only accept the expected map layout.
	inline TMap<FName, FAnimGraphNodePropertyBinding>* GetAnimNodePropertyBindings(UAnimGraphNode_Base* AnimNode)
	{
		if (!AnimNode)
		{
			return nullptr;
		}

#if !SMITHUE_UE58
		return &AnimNode->PropertyBindings;
#else
		FObjectProperty* BindingProp = CastField<FObjectProperty>(AnimNode->GetClass()->FindPropertyByName(TEXT("Binding")));
		if (!BindingProp)
		{
			return nullptr;
		}

		UObject* BindingObj = BindingProp->GetObjectPropertyValue_InContainer(AnimNode);
		if (!BindingObj)
		{
			return nullptr;
		}

		FMapProperty* MapProp = CastField<FMapProperty>(BindingObj->GetClass()->FindPropertyByName(TEXT("PropertyBindings")));
		const auto* Value = MapProp ? CastField<FStructProperty>(MapProp->ValueProp) : nullptr;
		if (!Value || !CastField<FNameProperty>(MapProp->KeyProp) || !Value->Struct
			|| Value->Struct->GetPathName() != TEXT("/Script/AnimGraph.AnimGraphNodePropertyBinding")
			|| Value->GetElementSize() != sizeof(FAnimGraphNodePropertyBinding))
		{
			return nullptr;
		}

		return MapProp->ContainerPtrToValuePtr<TMap<FName, FAnimGraphNodePropertyBinding>>(BindingObj);
#endif
	}
}
